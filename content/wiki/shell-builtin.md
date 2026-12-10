---
title: "셸 빌트인"
date: 2026-12-10T16:33:03+09:00
draft: false
tags: ["shell", "zsh", "bash"]
summary: "셸 프로세스 안에 구현된 명령. 같은 이름의 외부 실행 파일보다 먼저 선택된다."
altnames: ["shell builtin", "builtin"]
---

셸 빌트인은 별도 실행 파일 없이 셸 자체에 구현된 명령이다. `cd`, `echo`, `test`, `read` 가 대표적이다.

## 무엇인가

셸은 명령 이름을 정해진 순서로 찾는다. zsh 기준으로 alias, 예약어, 함수, 빌트인을 먼저 보고, 그다음에 `PATH` 의 실행 파일을 찾는다.
그래서 빌트인과 이름이 같은 외부 명령은 경로를 적지 않으면 실행되지 않는다.

어떤 것이 잡히는지는 이렇게 확인한다.

```bash
whence -wa log     # zsh
type -a log        # bash
```

외부 명령을 강제로 부르는 방법은 셋이다.

```bash
/usr/bin/log show ...      # 절대 경로
command log show ...       # 함수·빌트인 건너뛰기
disable log                # zsh: 현재 셸에서 빌트인 끄기
```

## 알아둘 것

빌트인 목록은 셸마다 다르다. zsh에는 `log`, `where`, `whence` 같은 bash에 없는 빌트인이 있어서, bash에서 되던 명령이 zsh에서 엉뚱하게 동작할 수 있다.
`echo` 처럼 셸마다 옵션 해석이 다른 빌트인도 있다. 이식성이 필요한 스크립트에서는 `printf` 를 쓴다.
