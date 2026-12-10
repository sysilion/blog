---
title: "SMF"
date: 2026-12-10T17:17:47+09:00
draft: false
tags: ["solaris", "unix", "service"]
summary: "Solaris 10 부터 들어간 서비스 관리 프레임워크. init 스크립트 대신 매니페스트로 서비스를 정의하고 의존성·재시작을 관리한다."
altnames: ["Service Management Facility", "svcadm", "svcs"]
---

SMF(Service Management Facility)는 Solaris 10 에서 `/etc/init.d` 스크립트를 대신하려고 들어온 서비스 관리자다. Linux 의 systemd 와 비슷한 자리에 있다.

## 구조

- 서비스는 FMRI 라는 이름으로 부른다. 예: `svc:/network/ssh:default`.
- 정의는 XML 매니페스트로 하고 `svccfg import` 로 저장소에 넣는다. 시작·정지 명령, 의존성, 재시작 정책이 들어간다.
- 상태 확인은 `svcs -xv`, 켜고 끄기는 `svcadm enable|disable|restart`, 로그는 `/var/svc/log/<서비스>.log`.
- 기본 서비스 모델(contract)은 시작 메서드가 띄운 프로세스가 모두 죽으면 서비스가 죽었다고 보고 다시 시작한다.

## 알아둘 것

- 짧은 시간에 여러 번 죽으면 재시작을 멈추고 `maintenance` 상태로 내린다. 로그에 `Restarting too quickly` 가 남는다. 원인을 고친 뒤 `svcadm clear <FMRI>` 로 풀어야 다시 돈다.
- 시작 스크립트가 데몬을 백그라운드로 띄우고 바로 끝나는 것은 정상이다. 반대로 시작 메서드가 끝나지 않고 붙잡혀 있으면 타임아웃으로 실패 처리된다.
- AIX 에는 SMF 가 없다. 같은 역할은 SRC(`startsrc`, `lssrc`)와 `/etc/inittab` 이 한다.
