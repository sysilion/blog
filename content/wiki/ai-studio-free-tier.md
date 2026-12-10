---
title: "AI Studio 무료 등급"
date: 2026-12-03T11:12:01+09:00
draft: false
tags: ["gemini", "llm"]
summary: "Google AI Studio API 키를 결제 없이 쓸 때 적용되는 Gemini API 사용 한도."
altnames: ["Gemini API free tier", "AI Studio free tier", "Gemini 무료 등급"]
---

결제 계정을 연결하지 않은 Google AI Studio 키에 걸리는 Gemini API 사용 한도다.

## 무엇인가

- 한도는 프로젝트 × 모델 단위로 잡힌다. 분당 요청 수, 하루 요청 수, 분당·하루 입력 토큰 수가 따로 있다 (`quotaId` 예: `GenerateRequestsPerDayPerProjectPerModel-FreeTier`).
- 무료로 열지 않은 모델도 모델 목록(`/v1beta/models`)에는 나온다. 이런 모델은 한도가 0이어서 첫 요청부터 429가 난다.
- 한도를 넘으면 HTTP 429와 `google.rpc.QuotaFailure` 상세가 온다. 붐벼서 거절될 때는 503이다.

## 알아둘 것

- 무료 등급으로 보낸 입력은 Google이 제품 개선에 쓸 수 있다.
- 실제 한도는 https://ai.dev/rate-limit 에서 본다.
