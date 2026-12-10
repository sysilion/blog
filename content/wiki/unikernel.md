---
title: "Unikernel"
date: 2026-12-07T18:20:22+09:00
draft: false
tags: ["os", "kernel", "virtualization"]
summary: "앱 하나와 그 앱이 쓰는 OS 기능만 한 바이너리로 묶어 하이퍼바이저 위에서 바로 부팅하는 단일 목적 머신 이미지."
altnames: ["유니커널"]
---

Unikernel 은 앱 하나와 그 앱에 필요한 OS 기능만 한 이미지로 링크해, 하이퍼바이저 위에서 VM 처럼 바로 부팅시키는 방식이다.

## 구조

- 커널 모드와 유저 모드의 구분이 없거나 거의 없다. 주소 공간도 하나다.
- 쓰지 않는 드라이버나 syscall 은 링크 단계에서 빠진다. 이미지가 수 MB 수준이고 부팅이 빠르다.
- 격리는 하이퍼바이저가 맡는다. 앱 하나가 VM 하나다.

대표 구현으로 MirageOS(OCaml), Unikraft, OSv, IncludeOS, NanoVMs 가 있다. OSv 는 Linux 바이너리 호환 계층도 갖고 있다.

## 알아둘 것

- [[exokernel]] 의 library OS 를 앱 하나에 맞춰 극단까지 줄인 형태로 볼 수 있다.
- 프로세스가 하나뿐이라 `fork` 가 없거나 제한적이다. 기존 Linux 앱을 그대로 옮기기 어려운 경우가 많다.
- 디버깅 도구(gdb, strace, ps)를 평소처럼 쓸 수 없다는 점이 실무에서 자주 걸린다.
