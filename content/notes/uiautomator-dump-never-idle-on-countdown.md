---
title: "카운트다운 타이머가 도는 홈 화면은 uiautomator 덤프가 끝내 실패한다"
date: 2026-12-10T23:21:03+09:00
draft: false
tags: ["android", "uiautomator", "자동화"]
summary: "지마켓 앱 홈의 '출석체크' 아이콘이 화면에 뻔히 보이는데 자동화는 매번 못 찾았다"
---

## 무슨 일이

지마켓 앱 출석 자동화가 이틀 연속 `'출석체크' 를 찾지 못함` 으로 끝났다. 실패 스크린샷에는 홈 아이콘 줄 맨 왼쪽에 '출석체크'가 그대로 보였다. 다시 돌려도 결과는 같았다.

## 원인

[[uiautomator]] 의 `dump` 는 화면이 idle 상태가 될 때까지 기다린다. 지마켓 홈에는 플래시세일 남은 시간(`00:44:53 남음`)이 초 단위로 바뀌고 배너도 넘어간다. 그래서 idle 이 오지 않고 덤프가 `ERROR: could not get idle state.` 로 끝난다. 자동화 코드는 이 경우 노드를 빈 목록으로 받으니 아무 라벨도 찾을 수 없었다.

아이콘 노드 자체는 정상이다. 다른 시점에 남은 덤프에는 `content-desc=" 출석체크"`, `bounds="[42,848][200,1046]"` 로 들어 있었다.

## 재현

```bash
D=<기기>
adb -s $D shell monkey -p com.ebay.kr.gmarket -c android.intent.category.LAUNCHER 1
sleep 8
adb -s $D shell uiautomator dump /sdcard/u.xml
# ERROR: could not get idle state.
```

같은 앱이라도 출석 페이지(`CommonWebViewActivity` 웹뷰)는 바로 덤프된다.

## 그래서

홈 화면은 덤프하지 않고 좌표 `(0.112, 0.359)` 를 눌러 들어가게 바꿨다. 도착 여부는 웹뷰에서 `누적 출첵` 글자가 보이는지로 판단한다. 시럽 앱이 같은 이유로 이미 이 방식을 쓰고 있었다.

## 한 줄

라벨이 화면에 보이는데 못 찾는다고 나오면 먼저 `uiautomator dump` 를 손으로 떠서 `could not get idle state` 가 나오는지 본다. 나오면 그 화면은 좌표로 지나가고, 덤프는 다음 화면에서 한다.
