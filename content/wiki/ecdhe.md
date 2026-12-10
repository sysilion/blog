---
title: "ECDHE"
date: 2026-12-10T17:17:47+09:00
draft: false
tags: ["tls", "암호"]
summary: "타원곡선 위에서 매 연결마다 새 키 쌍을 만들어 공유 비밀을 합의하는 TLS 키 교환 방식. 전방 비밀성을 준다."
altnames: ["Elliptic Curve Diffie-Hellman Ephemeral"]
---

ECDHE 는 TLS 핸드셰이크에서 쓰는 키 교환 방식이다. 클라이언트와 서버가 연결마다 임시(ephemeral) 타원곡선 키 쌍을 새로 만들고, Diffie-Hellman 으로 같은 공유 비밀을 계산한다.

## 구조

- 암호 스위트 이름 앞부분에 드러난다. `ECDHE-RSA-AES128-GCM-SHA256` 은 키 교환 ECDHE, 서버 인증 RSA, 대칭 암호 AES-128-GCM 이라는 뜻이다.
- 임시 키는 연결이 끝나면 버린다. 서버 개인키가 나중에 털려도 녹화해 둔 과거 트래픽을 풀 수 없다(전방 비밀성, forward secrecy).
- 쓰는 곡선은 `supported_groups` 확장으로 협상한다. 흔히 X25519, P-256(secp256r1).
- TLS 1.3 은 정적 RSA 키 교환을 없애서 (EC)DHE 만 남았다.

## 알아둘 것

- OpenSSL 은 0.9.8 에서 EC 암호 스위트를 들여왔고 1.0.0 부터 기본 목록에 넣었다. 다만 버전이 충분해도 특허 문제로 \`no-ec\` 옵션을 켜고 빌드한 배포판(예전 Solaris, RHEL 일부)은 ECDHE 를 하나도 모른다. 이런 클라이언트는 ECDHE 만 받는 서버와 공통 암호 스위트가 없어 \`handshake failure\` 로 끊긴다. \`openssl ciphers -v | grep -c ECDHE\` 가 0 이면 이 경우다.
- 서버 쪽 `ssl_ciphers` 를 ECDHE 계열로 좁히면 이런 오래된 클라이언트가 한꺼번에 떨어져 나간다. 조이기 전에 접속하는 클라이언트 목록을 먼저 본다.
