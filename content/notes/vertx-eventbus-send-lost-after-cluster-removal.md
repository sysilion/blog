---
title: "클러스터를 걷어 낸 뒤 eventBus.send() 알림이 조용히 사라졌다"
date: 2026-12-08T16:40:00+09:00
draft: false
tags: ["java", "vertx", "삽질"]
summary: "Vert.x 클러스터를 없애고 프로세스를 나눴더니, 다른 프로세스로 가던 send() 가 받는 쪽 없이 버려졌다. 호스트 이름을 바꿔도 재시작 전까지 로그에 옛 이름이 붙었다."
---

## 무슨 일이

관리 화면에서 호스트 이름을 바꿔도, 그 뒤에 수집된 로그에 계속 옛 이름이 붙는다는 보고가 왔다.
테스트 서버에서 에이전트가 붙은 호스트 하나의 이름만 바꿔 봤다.
그 뒤 들어온 이벤트 로그 46건과 리소스 로그 11건이 모두 옛 이름이었다.
에러 로그는 어디에도 없었다. 수집 서비스를 재시작하면 새 이름이 붙었다.

## 원인

이름이 바뀌면 API 서버가 Vert.x 이벤트 버스로 에이전트 관리 모듈에 알린다.

```java
vertx.eventBus().send("hostname_change", body);
```

예전에는 두 서비스가 Hazelcast 클러스터로 묶여 있었다. 이벤트 버스 하나를 같이 써서 이 알림이 건너갔다.
얼마 전 클러스터를 걷어 내고, 에이전트 관리 모듈은 수집 서비스라는 별도 프로세스 안으로 옮겨졌다.
이제 API 서버의 이벤트 버스에는 그 주소를 받는 consumer 가 없다.

`send()` 는 받는 쪽이 없어도 보낸 쪽에 아무것도 알리지 않는다. 메시지는 그냥 버려진다.
에이전트 관리 모듈은 기동할 때 DB 에서 읽은 호스트 정보를 메모리에 들고 있다. 그래서 재시작 전까지 옛 이름을 로그에 찍었다.

클러스터를 없앨 때 이 호출은 컴파일도 되고 예외도 안 나서 아무도 몰랐다.

## 재현

클러스터 없이 Vert.x 인스턴스 두 개를 만들면, 다른 프로세스로 나뉜 상황과 같다(vertx-core 4.5.33).

```java
import io.vertx.core.Vertx;

public class Repro {
  public static void main(String[] a) throws Exception {
    Vertx api = Vertx.vertx();     // 알리는 쪽
    Vertx manager = Vertx.vertx();  // 받아야 하는 쪽
    manager.eventBus().consumer("hostname_change", m -> System.out.println("받음: " + m.body()));

    api.eventBus().send("hostname_change", "web-01 -> web-01-new");
    System.out.println("send() 끝, 예외 없음");

    api.eventBus().request("hostname_change", "web-01 -> web-01-new")
       .onFailure(e -> System.out.println("request() 실패: " + e.getMessage()));

    Thread.sleep(500);
    api.close(); manager.close();
  }
}
```

```text
send() 끝, 예외 없음
request() 실패: No handlers for address hostname_change
```

"받음" 은 한 번도 찍히지 않는다. `request()` 는 받는 쪽이 없으면 `No handlers` 로 실패하지만 `send()` 는 조용하다.

## 그래서

에이전트 관리 모듈에 이름 변경을 받는 HTTP 엔드포인트를 만들고, API 서버가 그쪽으로 알리게 바꿨다.
다시 이름을 바꾸니 재시작 없이 모듈의 메모리가 바로 바뀌었고, 그 뒤 로그 100건에 새 이름이 붙었다.
리소스 로그는 수집 주기 때문에 약 1분 늦게 새 이름이 붙었다.

클러스터를 걷어 낼 때 확인했어야 할 것은 프로세스 경계를 넘던 `eventBus().send()` 호출 목록이었다.
주소마다 같은 프로세스에 consumer 가 있는지 grep 으로 대조하면 된다.

## 한 줄

> 이벤트 버스를 쪼갰다면 `send()` 로 보내던 주소마다 받는 쪽이 아직 같은 버스에 있는지 확인한다. 없으면 에러 없이 버려진다.
