---
title: "gVisor"
date: 2026-12-07T18:20:22+09:00
draft: false
tags: ["container", "security", "linux"]
summary: "컨테이너의 Linux syscall 을 호스트 커널 대신 유저스페이스 커널(Sentry)이 받아 처리하는 Google 의 샌드박스 런타임."
altnames: ["runsc"]
---

gVisor 는 컨테이너 앱이 부르는 Linux syscall 을 호스트 커널에 바로 넘기지 않고, Go 로 짠 유저스페이스 커널이 대신 처리하게 하는 컨테이너 런타임이다.

## 구조

- Sentry: Linux syscall, 파일 디스크립터, 시그널, 네트워크 스택(netstack)을 구현한 유저스페이스 커널. 컨테이너마다 하나씩 뜬다.
- Gofer: 호스트 파일시스템 접근을 중개하는 별도 프로세스.
- Platform: 앱의 syscall 을 Sentry 로 가로채는 방법. `ptrace`, KVM, systrap 중 고른다.
- OCI 런타임 이름은 `runsc` 다. Docker 나 containerd 에서 `runc` 대신 지정해서 쓴다.

## 알아둘 것

- Sentry 자체는 호스트 커널에 제한된 syscall 만 부른다(seccomp 으로 묶여 있다). 앱이 호스트 커널 취약점을 직접 때리기 어려워지는 게 목적이다.
- syscall 마다 가로채기 비용이 들어 I/O 가 많은 워크로드는 느려진다.
- Linux 의 모든 syscall 과 `/proc` 항목을 구현하지는 않는다. 호환성 표를 먼저 확인할 것.
- [[exokernel]] 의 library OS 와 달리 Sentry 는 앱과 별도 프로세스다.
