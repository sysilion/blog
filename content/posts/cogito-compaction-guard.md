---
title: "Cogito: 요약이 지어낸 경로를 버리는 컨텍스트 압축 엔진"
date: 2026-12-07T18:28:36+09:00
draft: false
tags: ["llm", "agent", "compaction", "sqlite", "오픈소스-분석"]
summary: "namsh1114/cogito 는 로컬 LLM 앱 Strata Desktop 의 압축 엔진을 갈아 끼운다. 요약을 증분으로 쌓고, 원문에 없는 경로가 나오면 그 요약을 버리고 원본 대화를 남긴다."
---

[namsh1114/cogito](https://github.com/namsh1114/cogito) 는 Windows 용 로컬 LLM 앱 [[strata|Strata Desktop]] 에 끼워 쓰는 애드온이다.
2026년 12월 5일에 올라온 개인 프로젝트이고 라이선스는 MIT 다. Node.js 모듈 네 개, 그리고 Go 로 짠 트레이 앱과 설치기로 되어 있다.

에이전트와 오래 대화하면 컨텍스트 창이 차고, 하네스가 앞부분을 요약해 접는다([[context-compaction]]).
이때 요약 모델이 파일 경로 한 글자나 CLI 플래그 하나를 틀리게 적으면, 에이전트는 그다음부터 없는 파일을 찾는다.
Cogito 는 요약을 검사해 이상하면 버리고, 접힌 원문의 세부 정보는 따로 저장해 둔다.

## 압축 엔진 교체

`src/cogito-compaction-engine.mjs` 는 Strata 내장 엔진 `@deepseek-ai/dsh-compaction-basic` 의 `BasicCompactionEngine` 을 상속한다.
의존 패키지는 Strata 설치 폴더의 `node_modules` 에서 직접 찾아 import 한다.

```js
const loadPkg = (pkg) => import(pathToFileURL(join(HARNESS_DIR, "node_modules", "@deepseek-ai", pkg, "lib", "index.js")).href);
```

기본 엔진은 요약을 매번 처음부터 만든다. Cogito 는 대화에 `<compacted-summary>` 블록이 이미 있으면 그걸 이전 상태로 읽고,
요약 모델에게 그 뒤에 바뀐 것만 쓰게 한다. 요약 요청은 대화 끝에 user 메시지 하나를 덧붙이는 식이라 앞쪽 프롬프트가 그대로 남는다.
README 가 "KV 캐시를 보존한다"고 쓴 게 이 부분이다([[kv-cache]]).

출력 형식은 `incremental-prompt.mjs` 에 고정돼 있다.

```text
## Summary          완료한 일, 반복하면 안 되는 실패
## Project Vector   - [ADD|UPDATE|REMOVE] <key>: <결정·제약>
## Working Memory   지금 목표, 막힌 것, 바로 다음 한 걸음
```

Project Vector 는 키-값 형태의 결정 목록이다. 이전 요약에 있던 키를 프롬프트에 다시 보여 주고, 값을 바꾸려면 `[UPDATE]` 나 `[REMOVE]` 를 붙이라고 요구한다.
출력은 목표 500토큰, 상한 1,200토큰이다.

컨텍스트가 이미 넘쳐서 압축이 불린 경우(`context-overflow`)는 기본 엔진에 맡긴다. `COGITO_COMPACTION_MODE=stock-delegate` 를 주면 항상 기본 엔진을 쓴다.

## 게이트 두 개

요약이 나오면 `hygiene-gate.mjs` 가 검사한다.

Reference 게이트는 요약에서 경로와 백틱 식별자를 정규식으로 뽑아 접힌 원문과 이전 요약에서 문자열로 찾는다.
하나라도 없으면 요약 모델이 지어낸 것으로 보고 거부한다. 경로 전체가 없더라도 다섯 글자 이상인 파일명이 원문에 있으면 통과다.

```js
const missingPaths = cited.paths.filter((p) => {
	if (corpus.includes(p)) return false;
	const base = basenameOf(p);
	return !(base.length >= 5 && corpus.includes(base));
});
```

Conflict 게이트는 Project Vector 를 본다. "never", "must not", "금지", "하지 않는다" 같은 말이 들어 있던 제약이 `[REMOVE]` 없이 뒤집혔거나,
같은 키가 `[UPDATE]` 없이 다른 값으로 다시 나오면 거부한다. 사용자가 "테스트 파일은 건드리지 마" 라고 했는데 요약이 그 말을 슬쩍 빼는 경우가 대상이다.

거부되면 사유를 `CORRECTION REQUIRED: ...` 로 붙여 한 번 더 요청한다. 두 번 다 실패하거나, 호출당 60초 또는 전체 120초를 넘기면
`CogitoKeepOriginalError` 를 던지고 압축을 포기한다. 대화는 원본 그대로 남는다. 틀린 요약보다 컨텍스트를 조금 더 쓰는 쪽을 고른 셈이다.
시도마다 결과(`committed`, `retry`, `keep_original`)가 세션에 마커로 남고, 트레이 앱이 그걸 모아 보여 준다.

## 접힌 원문에서 앵커 수확

`cogito-memory-plugin.mjs` 는 Strata 의 `compaction/summary`, `compaction/prune` 이벤트를 구독한다.
압축으로 가려진 메시지를 다시 읽어 정규식으로 앵커 다섯 종류를 뽑는다.

| kind | 뽑는 것 |
| --- | --- |
| `path` | `C:\...` 형태의 Windows 경로 |
| `code` | 백틱 안 4~90자 |
| `flag` | `--some-flag 123` |
| `number` | `%`, `MiB`, `GB`, `tok/s`, `ms` 같은 단위가 붙은 숫자 |
| `quote` | 사용자 메시지 안의 한국어 따옴표 인용 |

경로는 Windows 형식만 잡는다. 앵커마다 앞뒤 90자를 스니펫으로 붙여 `node:sqlite` 에 넣고, 검색 인덱스는 [[fts5]] 가상 테이블 두 벌을 둔다.
`unicode61` 토크나이저 쪽은 단어 검색용이고, `trigram` 토크나이저 쪽은 한국어나 경로 일부 같은 부분 문자열 검색용이다.
퍼지 점수 0.25 미만은 버리고, 세션은 최근 10개만 남긴다.

이 기억은 프롬프트에 자동으로 넣지 않는다. 모델에게 `memory_search` 도구를 하나 등록해 두고, 필요할 때 모델이 부르게 한다.

```json
{ "query": "*", "kind": "path", "scope": "auto", "limit": 10 }
```

`scope: auto` 는 현재 세션부터 찾고 없으면 전체로 넓힌다. `query: "*"` 는 최근에 접힌 앵커를 최신순으로 나열한다.
임베딩 모델도 벡터 DB 도 없이 SQLite 하나로 끝냈다. 로컬 LLM 이 GPU 를 차지하고 있는 환경이라 이쪽이 맞아 보인다.

## Strata 에 끼워 넣는 방법

`dash-tray/patcher.go` 는 Strata 의 `preset.mjs` 를 직접 고친다. 정규식으로 아래 항목을 찾아

```js
{ id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', ... }
```

`name` 을 `file:///.../cogito-compaction-engine.mjs` 로 바꾸고, `tool-goal` 항목 뒤에 `cogito-memory` 줄을 넣는다.
고치기 전에 원본을 `backups/` 에 복사하고, 고친 뒤 `node --check` 로 문법을 확인해 실패하면 원본을 되돌려 놓는다.
전후 SHA-256 은 `applied-version.json` 에 남는다. 제거할 때는 같은 정규식을 반대 방향으로 적용한다.

백업과 검증은 꼼꼼하지만, 남의 앱 설정 파일을 정규식으로 고치는 방식이라 오래 버티기는 어렵다.
Strata 가 업데이트되면 `preset.mjs` 가 순정으로 돌아가고, 내부 패키지 API 가 바뀌면 엔진 import 부터 실패한다.
README 도 이걸 알고 있어서 트레이 아이콘이 빨간색이면 "배선 복구" 버튼을 누르라고 안내한다.

그 밖에 확인한 것:

- 소스에 외부로 나가는 HTTP 호출은 없다. 레지스트리는 HKCU 의 자동 실행 키와 Uninstall 키만 쓴다.
- 배포 exe 는 코드 서명이 없다. `CHECKSUMS.txt` 로 해시만 대조할 수 있다.
- 엔진 첫 줄 주석은 롤백 방법으로 `scripts/apply-host-patch.mjs --restore` 를 안내하는데, 저장소에 그 파일이 없다.
- 테스트는 게이트와 엔진 계약 테스트 15건이고, 돌리려면 Strata 에 들어 있는 Node v24 가 필요하다.

## 다른 하네스에 가져갈 만한 것

Reference 게이트는 어느 에이전트 하네스에나 붙일 수 있을 만큼 단순하다. 요약에서 경로와 식별자를 뽑아 원문에서 문자열 검색만 하면 된다.
프롬프트로 "경로를 지어내지 마" 라고 당부하는 데 그치지 않고, 지어낸 요약은 코드로 걸러 버린다.

빈틈도 있다. 비교 전에 전부 소문자로 바꾸니 대소문자만 틀린 경로는 통과하고, 요약이 경로를 아예 빠뜨린 경우는 잡지 못한다.
Cogito 에서는 빠뜨린 쪽을 앵커 저장소와 `memory_search` 가 메운다. 게이트만 떼어 가려면 그 짝도 같이 생각해야 한다.
