---
title: "FTS5"
date: 2026-12-07T18:28:36+09:00
draft: false
tags: ["sqlite", "search"]
summary: "SQLite 에 내장된 전문 검색(full-text search) 가상 테이블 모듈. 토크나이저를 골라 단어 검색이나 부분 문자열 검색을 한다."
altnames: ["SQLite FTS5", "fts"]
---

FTS5 는 SQLite 의 전문 검색 확장이다. 가상 테이블을 만들어 텍스트를 넣으면 역색인을 만들어 `MATCH` 질의로 찾는다.

## 구조

```sql
CREATE VIRTUAL TABLE docs USING fts5(text, tokenize='unicode61');
SELECT rowid, bm25(docs) FROM docs WHERE docs MATCH 'compaction' ORDER BY bm25(docs);
```

- 토크나이저: `unicode61`(기본, 유니코드 단어 경계), `porter`(영어 어간), `ascii`, `trigram`(3글자 단위).
- 순위: `bm25()` 함수. 점수는 작을수록(더 음수일수록) 잘 맞는 것이다.
- 보조 함수: `highlight()`, `snippet()` 으로 맞은 부분을 표시한다.

## 알아둘 것

- `unicode61` 은 공백과 구두점으로 자르기 때문에 한국어 조사가 붙은 어절을 그대로 한 토큰으로 본다. "압축을" 로는 "압축" 이 안 맞는다.
- `trigram` 은 부분 문자열 검색(`LIKE '%..%'` 대용)이 되지만 3글자 미만 질의는 색인을 못 쓰고, 색인 크기가 커진다.
- 그래서 둘을 같이 두는 구성(단어 검색용 + trigram 용)이 흔하다.
- Node.js 22.5+ 의 `node:sqlite` 에도 FTS5 가 들어 있어 별도 의존성 없이 쓸 수 있다.
