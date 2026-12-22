---
title: "주소창에서는 열리는 favicon이 내 사이트의 img 태그에서는 403이 난다"
date: 2026-12-23T02:43:01+09:00
draft: false
tags: ["subculture-timeline", "http", "이미지"]
summary: "엔드필드 아이콘만 사이트에서 사라졌다. CDN이 외부 Referer를 403으로 막고 있었다."
---

## 무슨 일이

서브컬쳐 타임라인에서 명일방주: 엔드필드만 게임 아이콘이 보이지 않았다. `iconUrl` 은 채워져 있었고,
curl로 받아도 200에 정상 ICO 파일이 왔다. 로컬 HTML을 `file://` 로 열었을 때도 잘 나왔다.

## 원인

`web.hycdn.cn` 이 외부 사이트의 [[referer|Referer]]가 붙은 요청을 403으로 돌려보낸다. curl 기본 요청과
`file://` 페이지는 Referer를 보내지 않아 통과했다. 사이트 쪽에는 로드에 실패한 이미지를 숨기는 처리가 있어서
깨진 그림 표시도 남지 않았다.

## 재현

```bash
U=https://web.hycdn.cn/favicon.ico
curl -s -o /dev/null -w '%{http_code}\n' "$U"                              # 200
curl -s -o /dev/null -w '%{http_code}\n' -e https://bizu.is-a.dev/ "$U"   # 403
```

## 그래서

아이콘 주소를 App Store의 공식 앱 아이콘(`mzstatic.com`)으로 바꿨다. iTunes lookup API의 `artworkUrl100` 에서
크기 부분만 `128x128bb.png` 로 고치면 되고, Referer를 붙여도 200이 온다.

## 한 줄

> 외부 이미지 URL을 데이터에 넣기 전에 `curl -e <내 사이트 주소>` 로 한 번 더 확인한다.
