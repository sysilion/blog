---
title: "공개 MCP 서버는 initialize 없이 curl 한 번으로 tools/call 이 된다"
date: 2026-12-15T15:16:15+09:00
draft: false
tags: ["mcp", "json-rpc", "subculture-timeline"]
summary: "ttvdrops 의 /mcp 에 tools/call 을 바로 POST 하면 결과가 온다. 인자 모양은 소스 시그니처와 다르다."
---

## 무슨 일이

subculture-timeline 에 Twitch·치지직 드롭스를 넣으려고 ttvdrops.lovinator.space 의 데이터를 찾았다.
JSON API 는 없고 [[mcp]] 서버(`/mcp`)만 있었다. MCP 클라이언트 라이브러리를 붙여야 하나 했는데,
`initialize` 핸드셰이크 없이 `tools/call` 을 바로 POST 해도 응답이 왔다.
수집 스크립트는 결국 `requests.post` 하나로 끝났다.

처음 호출은 실패했다. 서버 소스에서 도구 함수가 `search_drops(request, params: SearchDropsParams)` 로 생겨서
`{"params": {...}}` 로 감쌌더니 `unknown field 'params'` 가 돌아왔다. 인자는 감싸지 않고 필드를 그대로 넣어야 한다.

## 원인

이 서버는 세션을 요구하지 않는다. 요청 하나를 그 자체로 완결된 [[json-rpc]] 호출로 처리하니
`initialize` 를 건너뛰어도 된다. `tools/list` 도 같은 방식으로 바로 불렸다.
세션을 쓰는 서버라면 `initialize` 응답의 `Mcp-Session-Id` 를 다음 요청에 실어야 할 것이다(이번에 확인하지는 않았다).

인자 모양은 도구 정의의 `inputSchema` 가 정한다. 프레임워크가 `params` 구조체의 필드를 펼쳐서 스키마를 만들었으니,
파이썬 시그니처가 아니라 `tools/list` 결과를 봐야 한다.

## 재현

```bash
curl -sS -X POST https://ttvdrops.lovinator.space/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"search_drops","arguments":{"game":"Genshin Impact","limit":3}}}'
# → result.structuredContent.items[...]

# 감싸면 실패
#   "arguments":{"params":{"game":"Genshin Impact"}}
# → isError: true, "Invalid arguments: unknown field `params`"
```

## 그래서

MCP 명세는 `Accept: application/json, text/event-stream` 을 요구한다. ttvdrops 는 빼도 200 을 줬지만 넣어 두는 쪽이 안전하다.
결과는 `structuredContent` 에 객체로 오고, 없으면 `content[0].text` 에 JSON 문자열로 온다. 둘 다 받게 짰다.

## 한 줄

데이터 소스가 MCP 서버만 열어 두었으면 SDK 를 붙이기 전에 `tools/call` 을 curl 로 먼저 쏴 본다. 인자 모양은 `tools/list` 의 `inputSchema` 로 확인한다.
