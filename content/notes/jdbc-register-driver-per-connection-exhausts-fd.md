---
title: "연결마다 registerDriver 를 불렀더니 접속 실패 한 번에 FD 4096 이 찼다"
date: 2026-12-14T20:30:00+09:00
draft: false
tags: ["java", "linux", "삽질"]
summary: "DB 수집 코드가 연결할 때마다 JDBC 드라이버를 등록했다. 등록 목록이 쌓인 뒤 접속이 한 번 실패하면 DriverManager 가 등록된 수만큼 다시 시도하고, 소켓을 바로 닫지 않는 드라이버에서는 1.2초 만에 FD 4096 이 찼다."
---

## 무슨 일이

여러 DB 에서 주기적으로 로그를 SELECT 해 오는 Java 수집 프로세스가 있다.
어느 새벽 대상 15개 정도가 SELECT 까지는 됐는데 그 뒤 파일 속성을 바꾸는 외부 명령에서 실패했다.

```text
Cannot run program "...": error=24, Too many open files
```

그 프로세스의 FD 는 4,093/4,096 이었고 대부분 소켓이었다.

## 원인

수집 DAO 는 DB 에 연결할 때마다 이렇게 했다.

```java
DriverManager.registerDriver(new SomeVendorDriver());
Connection c = DriverManager.getConnection(url, user, pass);
```

`registerDriver` 는 같은 클래스가 이미 있어도 새 인스턴스를 목록에 하나 더 넣는다.
그래서 프로세스가 오래 돌수록 목록이 길어진다.

`getConnection` 은 등록 목록을 앞에서부터 돌면서 URL 을 받는 드라이버마다 `connect` 를 부른다.
성공하면 거기서 끝나지만, 실패하면 다음 드라이버로 넘어간다.
같은 드라이버가 5,000번 등록돼 있으면 접속 실패 한 번이 접속 시도 5,000번이 된다.

여기에 실패한 연결의 소켓을 바로 닫지 않고 GC 가 finalize 할 때까지 남기는 드라이버가 걸리면, 시도할 때마다 FD 가 하나씩 남는다.

## 재현

JDK 8 에서 가짜 DB 서버를 띄우고 드라이버마다 같은 방식으로 돌려 봤다. 등록을 5,000번 쌓은 뒤 접속을 한 번 실패시켰다. FD 개수는 `/proc` 로 본다.

```bash
PID=$(pgrep -f Collector)
while sleep 0.2; do echo "$(date +%T.%N | cut -c1-12) fd=$(ls /proc/$PID/fd | wc -l)"; done
```

- 등록 목록이 계속 늘어난 드라이버: MSSQL, MySQL, MariaDB, Tibero, PostgreSQL, DB2, Altibase, CUBRID, MonetDB, Caché. Oracle(ojdbc14)과 Sybase 는 늘지 않았다.
- 그중 MonetDB 드라이버에서 접속 한 번 실패 뒤 1.2초 만에 FD 4,096개가 소켓으로 찼다. 그동안 외부 명령 실행이 `error=24` 로 실패했다.
- 이 프로세스는 10초마다 `System.gc()` 를 부른다. 다음 GC 뒤 FD 는 21개로 돌아왔다.
- 다른 드라이버는 "접속 직후 끊김"과 PostgreSQL 비밀번호 오류에서 소켓을 남기지 않았다. 실제 상용 DB 의 인증 실패는 확인하지 못했다.

실제 장애가 이 경로였는지는 아직 확정하지 않았다.
FD 가 4,093 근처에 계속 머무는지, 연결 실패 순간에만 치솟는지에 따라 원인이 갈린다. 5초 간격 FD 기록과 대상 DB 종류를 받아서 판단할 생각이다.

## 그래서

- 당장은 수집기 기동 스크립트에 `ulimit -n 65536` 을 넣으라고 안내했다. 이건 시간을 버는 조치일 뿐이다.
- 고칠 방향으로 잡은 것은 DAO 의 `registerDriver` 를 모두 빼고, `Class.forName` 이나 서비스 로더로 한 번만 등록하는 것이다. 접속에는 로그인 타임아웃도 건다.
- 외부 명령이 실패해도 그 회차가 수집 오류로 남지 않았다. 재수집 목록에도 안 떴다. 이것도 같이 고칠 거리다.

## 한 줄

> `DriverManager.registerDriver` 는 중복을 막지 않는다. 연결 코드 안에 두면 등록 목록이 계속 쌓이고, 접속 실패 한 번이 등록된 수만큼의 접속 시도가 된다.
