---
title: "zsh에서 log show 는 macOS 로그를 읽지 않는다"
date: 2026-12-10T16:33:03+09:00
draft: false
tags: ["zsh", "macos", "shell"]
summary: "zsh 내장 log 가 /usr/bin/log 를 가린다. 2>/dev/null 을 붙이면 '기록 없음'처럼 보인다."
---

## 무슨 일이

내부망 패킷 손실을 추적하다가 IP 충돌 기록이 있는지 보려고 zsh에서 이렇게 돌렸다.

```bash
log show --last 2d --predicate 'eventMessage CONTAINS[c] "conflict"' 2>/dev/null | grep -i conflict
```

출력이 비어서 충돌 기록이 없다고 판단했다. 한참 뒤 같은 명령을 `2>/dev/null` 없이 돌리자 에러가 나왔다.

```text
(eval):log:1: too many arguments
```

macOS 로그는 한 줄도 읽히지 않았다. "기록 없음"이라는 판단은 근거가 없었던 셈이다.

## 원인

zsh에는 `log` 라는 [[shell-builtin|셸 빌트인]]이 있다. `watch` 기능에 딸린 명령으로, 감시 중인 사용자의 로그인·로그아웃을 출력한다.
명령 이름을 찾을 때 빌트인이 `PATH` 보다 먼저라서 `log show ...` 는 `/usr/bin/log` 까지 가지 않는다.
빌트인은 인자를 받지 않으니 바로 에러를 내고, `2>/dev/null` 이 그 에러를 지우고, `grep` 은 빈 입력에 빈 출력을 낸다.

## 재현

```bash
$ zsh -c 'whence -wa log'
log: builtin
log: command

$ zsh -c 'log show --last 1m'
zsh:log:1: too many arguments

$ zsh -c 'log show --last 1m 2>/dev/null | wc -l'
       0

$ zsh -c 'command log help 2>&1 | head -1'
usage:
```

bash에는 이 빌트인이 없어서 같은 명령이 정상 동작한다.

## 그래서

zsh 스크립트나 zsh로 실행되는 도구 호출에서는 `/usr/bin/log` 또는 `command log` 로 부른다.
stderr를 버리는 파이프라인은 결과가 비었을 때 명령이 실제로 돌았는지부터 의심해야 한다.

## 한 줄

macOS 로그 조회 결과가 비면 `2>/dev/null` 을 떼고 한 번 더 돌려 보고, 부를 때는 `/usr/bin/log` 로 쓴다.
