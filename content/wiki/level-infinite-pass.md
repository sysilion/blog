---
title: "LEVEL INFINITE PASS"
date: 2026-11-29T04:10:23+09:00
draft: false
tags: ["game", "api"]
summary: "Level Infinite(텐센트) 퍼블리싱 게임 공용 계정·리워드 포인트 시스템."
altnames: ["LI PASS", "LIP", "lipass"]
---

Level Infinite가 퍼블리싱하는 게임(니케 등)이 같이 쓰는 계정이자 포인트(코인) 적립·교환 시스템이다.

## 구조

- 웹 입구가 여럿이다. `pass.levelinfinite.com`(리워드 센터)과 게임별 커뮤니티(니케는 `blablalink.com`)가 있고, 뒤에서는 같은 `lipass/Points` 서비스를 부른다.
- 요청마다 `x-channel-type` 헤더로 어느 입구에서 왔는지 밝힌다. `1`은 LI PASS 사이트, `2`는 blablalink다. 같은 API라도 이 값에 따라 보이는 task 목록이 달라진다.
- `x-common-params` 헤더에 `game_id`, `intl_game_id`, `area_id` 같은 게임 식별값을 JSON으로 넣는다. 니케는 `game_id=16`, `intl_game_id=29080`이다.
- 코인은 입구와 상관없이 한 지갑(`active_points`)에 쌓이고, 리워드 상점(`commodity/Commodity`)에서 게임 아이템으로 바꾼다.

## 알아둘 것

- 상점 품목은 대부분 월 1회 한정이라, 효율이 좋은 품목부터 사는 게 전부다.
- task 종류는 `task_type` 숫자로 구분한다. `11`(LadderSignIn)은 며칠 연속으로 단계가 올라가는 출석이다.
