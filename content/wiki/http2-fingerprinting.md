---
title: "HTTP/2 지문"
date: 2026-11-17T17:28:16+09:00
draft: false
tags: ["크롤링", "보안", "네트워크", "http2"]
summary: "HTTP/2 연결 초기에 보내는 SETTINGS·WINDOW_UPDATE·PRIORITY·헤더 순서로 클라이언트를 식별하는 기법."
altnames: ["HTTP/2 fingerprinting", "Akamai fingerprint", "H2 fingerprint"]
---

HTTP/2 연결을 열 때 클라이언트가 보내는 첫 프레임들의 모양으로 클라이언트 종류를 알아내는 기법.
[[tls-fingerprinting|TLS 지문]] 다음 계층에서 같은 일을 한다.

## 무엇을 보는가

HTTP/2 구현마다 연결 초기값을 다르게 정한다.

- SETTINGS 프레임에 넣는 항목과 값 (`HEADER_TABLE_SIZE`, `INITIAL_WINDOW_SIZE`, `MAX_HEADER_LIST_SIZE` 등)과 그 순서
- 연결 직후 보내는 WINDOW_UPDATE 증가량
- PRIORITY 프레임 사용 여부
- 의사 헤더(`:method`, `:authority`, `:scheme`, `:path`)의 나열 순서

Akamai가 이 값들을 한 줄 문자열로 묶는 형식을 공개해서 "Akamai 지문"이라고도 부른다.
크롬, 파이어폭스, curl(nghttp2), Go `net/http`가 서로 다른 값을 낸다.

## 알아둘 것

TLS 지문은 같고 HTTP 버전만 다른 두 요청의 결과가 갈리면 이 계층이 원인이다. curl이라면 `--http1.1` 로 바꿔 보는 것이 가장 빠른 확인이다.

흉내내려면 TLS와 HTTP/2를 같은 브라우저 기준으로 함께 맞춰야 한다. curl-impersonate(`curl_cffi`)와 Go `tls-client`는 둘을 한 프로필로 묶어 바꾼다.
TLS만 바꾸는 라이브러리(uTLS 단독 등)는 이 계층에서 다시 드러날 수 있다.
