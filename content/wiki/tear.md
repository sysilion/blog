---
title: "tear"
date: 2026-12-15T14:38:43+09:00
draft: false
tags: ["testing", "concurrency", "rust", "typescript"]
summary: "실제 코드를 수천 가지 순서로 돌려 동시성·상태·프로토콜 버그를 찾는 결정적 시뮬레이션·모델 기반 테스트 도구."
altnames: ["anomalyco/tear", "@anomaly/tear"]
---

tear 는 실제 프로그램을 여러 실행 순서로 돌려 동시성, 상태, 프로토콜 버그를 찾는 테스트 도구 모음이다.
저장소는 [anomalyco/tear](https://github.com/anomalyco/tear), 라이선스는 MIT, 기본 브랜치는 `dev` 다.

## 무엇인가

테스트 하나는 `hosts`, `choices`, `act`, `reply`, `check` 를 선언한 객체다.
`choices` 가 지금 가능한 다음 행동을 내놓으면 tear 가 그 순서를 바꿔 가며 실제 코드에 보내고, 시스템이 조용해질 때마다 `check` 의 불변식을 검사한다.

- 층: 1층은 호스트 프로세스로 실제 앱을 몰고, 2층은 속성 기반 테스트, 3층은 일반 단위 테스트다.
- 호스트 프로토콜 v4: JSON 줄을 fd 채널, Unix 소켓, loopback TCP 로 주고받는다. Rust, TypeScript, Swift, Kotlin 호스트가 있다.
- 결정성: `tear-det` 가 가상 시계, 시드, 난수 카운터를 공유 페이지에 두고 Linux·macOS 에서 실행을 재현 가능하게 만든다.
- 외부 서비스: 목을 쓰지 않는 게 원칙이다. LLM 이나 결제 API 같은 바깥 서비스만 tear 가 대신 응답한다.
- 실패 처리: 실패 입력을 가장 작게 줄이고(shrinking) 재생 토큰을 내준다. `tear view` 로 녹화를 한 걸음씩 볼 수 있다.

## 알아둘 것

```bash
npm install --save-dev @anomaly/tear
npx tear init shop && (cd shop && npm install)    # 일부러 심은 버그가 있는 예제
npx tear test shop/shop.tear.ts --plant-bug       # 줄인 실패와 재생 명령이 나온다
npx tear test shop/shop.tear.ts --replay <token>  # 그대로 재현
```

`*.tear.ts` 는 Node 프로젝트여도 Bun 으로 돈다. PATH 에 `bun` 이 없으면 실행되지 않는다.

종료 코드가 넷이다. `0` 통과, `1` 실패, `2` 한도에 걸려 판정 불가, `3` 사용법·인프라 오류. CI 에서 `2` 를 실패로 볼지 따로 정해야 한다.

원칙 문서(`PRINCIPLES.md`)는 모든 검사가 심어 둔 버그로 한 번은 실패하는 걸 확인하라고 요구한다. 통과만 본 검사는 믿지 않는다.

DB 게이트는 로컬 호스트에서만 돈다. `pg` 어댑터는 아직 없고 MySQL(`gateMysql2`)만 있다.
