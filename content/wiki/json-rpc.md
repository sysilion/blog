---
title: "JSON-RPC"
date: 2026-12-15T15:16:15+09:00
draft: false
tags: ["프로토콜", "rpc"]
summary: "메서드 이름과 인자를 JSON 객체 하나에 담아 보내는 가벼운 원격 호출 규약."
altnames: ["JSON-RPC 2.0", "jsonrpc"]
---

메서드 이름과 인자를 JSON 객체 하나에 담아 보내고, 같은 `id` 를 단 결과나 오류를 돌려받는 원격 호출 규약.

## 구조

요청은 `jsonrpc`(항상 `"2.0"`), `method`, `params`, `id` 네 필드다. `id` 가 없으면 응답을 받지 않는 알림(notification)이 된다.

```json
{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "get_stats", "arguments": {}}}
```

응답은 `result` 와 `error` 중 하나만 담는다. `error` 는 `code`(정수)와 `message` 를 가진다.
`-32601` 은 없는 메서드, `-32602` 는 잘못된 인자처럼 예약된 코드가 있다.

전송 계층은 정하지 않는다. HTTP POST, WebSocket, 표준 입출력 어디에 실어도 된다.
여러 요청을 배열로 묶어 한 번에 보내는 배치도 명세에 있다.

## 알아둘 것

- [[mcp]] 는 JSON-RPC 2.0 위에 서 있다. `initialize`, `tools/list`, `tools/call` 이 모두 메서드 이름이다.
- 도구 실행이 실패해도 JSON-RPC 차원에서는 성공 응답일 수 있다. MCP 는 도구 오류를 `result.isError: true` 로 돌려준다. `error` 필드만 보면 놓친다.
- `params` 는 배열(위치 인자)이나 객체(이름 인자) 둘 다 된다. 어느 쪽을 받는지는 서버가 정한다.
