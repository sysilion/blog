---
title: "Gemini 모델이 무료 등급에서 되는지는 429 메시지의 limit: 0으로 갈린다"
date: 2026-12-03T11:12:01+09:00
draft: false
tags: ["gemini", "llm"]
summary: "모델 목록에는 다 나오지만, 무료 키로 막힌 모델은 429와 함께 limit: 0을 돌려준다. 503은 무료로 쓸 수 있지만 붐비는 모델이다."
---

## 무슨 일이

AI Studio 무료 키로 `models` 목록을 받으면 `gemini-4-carbon`, `gemini-4-neon`, `gemini-pro-latest`까지 전부 나온다. 목록만 보고 기본 모델을 고르면 쓸 수 없는 모델이 들어갈 수 있어서, 생성 가능한 모델마다 짧은 요청을 하나씩 보내 봤다.

## 원인

[[ai-studio-free-tier]] 한도는 모델마다 따로 잡혀 있고, 무료로 열지 않은 모델은 한도가 0이다. 그래서 응답이 세 갈래로 나뉜다.

- 200: 무료로 바로 쓸 수 있다 (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash` 등).
- 503 "high demand": 무료 한도는 있는데 지금 붐빈다 (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.7-flash`). 막힌 모델들과 달리 429는 나오지 않았다.
- 429 + `limit: 0`: 무료 등급에서 막힌 모델이다 (`gemini-4-carbon`, `gemini-4-neon`, `gemini-3.1-pro-preview`). 한 번도 안 불렀는데도 "quota exceeded"라고 나와서 사용량 초과로 착각하기 쉽다.
- 404 "no longer available to new users": 새 사용자에게 닫힌 모델이다 (`gemini-2.5-pro`, `gemini-4-argon`).

Live 모델(`gemini-3.8-live` 등)은 `generateContent`가 없고 `bidiGenerateContent`(WebSocket)만 있어서 이 방법으로는 확인할 수 없다. `gemini-3.8-live`는 WebSocket으로 따로 붙여 보니 무료 키로 음성 응답이 왔다.

## 재현

```bash
curl -s -H "x-goog-api-key: $GEMINI_API_KEY" -H "Content-Type: application/json" \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-carbon:generateContent" \
  -d '{"contents":[{"parts":[{"text":"Say OK"}]}]}' | jq -r .error.message
# ... Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests,
#     limit: 0, model: gemini-4-carbon ...
```

## 그래서

log-detective의 대체 모델 목록(`GEMINI_PREFERRED`)을 200·503이 나온 모델로만 다시 짰다. 기본 모델이 503이면 `gemini-3.5-flash-lite`로 한 번 넘어가게 했다.

## 한 줄

무료 키로 쓸 모델을 고를 때는 목록 대신 모델마다 `Say OK`를 한 번씩 보내고, 429 본문에서 `limit: 0`을 찾는다.
