---
title: "Exokernel"
date: 2026-12-07T18:20:22+09:00
draft: false
tags: ["os", "kernel"]
summary: "커널은 하드웨어 자원의 보호와 다중화만 하고, 추상화(파일·프로세스·소켓)는 앱에 링크된 library OS 가 맡는 OS 구조."
altnames: ["library OS", "libOS", "엑소커널"]
---

Exokernel 은 커널이 하드웨어 자원을 안전하게 나눠 주는 일만 하고, 그 위의 추상화는 앱 쪽 라이브러리에 맡기는 OS 구조다.

## 구조

1995년 MIT 의 Engler, Kaashoek, O'Toole 이 SOSP 논문 "Exokernel: An Operating System Architecture for Application-Level Resource Management" 로 제안했다.

- 커널: 물리 메모리 페이지, CPU 시간, 디스크 블록, 네트워크 같은 자원을 누가 쓸 수 있는지만 관리한다.
- library OS: 파일시스템, 프로세스, TCP 같은 추상화를 구현한 라이브러리. 앱과 같은 주소 공간에서 돈다.

앱마다 다른 library OS 를 쓸 수 있으니 웹 서버는 자기 전용 캐시 정책이나 네트워크 스택을 가질 수 있다.

## 알아둘 것

- 마이크로커널과 다르다. 마이크로커널은 OS 서비스를 별도 서버 프로세스로 빼고 IPC 로 부르지만, library OS 는 앱 프로세스 안에 링크된다.
- 앱 하나만 돌리도록 library OS 를 극단까지 줄이고 커널 대신 하이퍼바이저 위에 올리면 [[unikernel]] 이 된다.
- 같은 발상이 이름을 바꿔 계속 나온다. Drawbridge(Windows 의 libOS), Graphene/Gramine, 그리고 syscall 을 가로채 유저스페이스 커널로 처리하는 [[gvisor]] 가 가까운 친척이다.
