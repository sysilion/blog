---
title: "옛 Unix 에서 curl | ksh 한 줄 설치가 조용히 성공한 이유"
date: 2026-11-30T12:22:53+09:00
draft: false
tags: ["shell", "보안", "unix", "solaris", "aix", "삽질"]
summary: "Solaris 10·11.3 과 AIX 6.1 에서 에이전트 한 줄 설치가 아무것도 깔지 않고 종료 코드 0 으로 끝났다. 옛 openssl 이 서버의 ECDHE 암호를 몰랐고, curl -s 와 파이프가 그 실패를 숨겼다."
---

에이전트를 설치하는 한 줄 명령이 있다. 관리 서버가 화면에 띄워 주고, 사용자는 대상 장비에 붙여 넣기만 한다.

```bash
curl -sk https://<관리서버>:9443/downloads/install_unix.sh \
  | su - root -c "ksh -s https://<관리서버>:9443 <서버IP> <호스트IP> <토큰>"
```

Solaris 11.4 와 AIX 7.3 에서는 잘 됐다. 그런데 Solaris 11.3 에서 깔았다는 보고가 왔고,
`ps -ef | grep` 으로 보면 에이전트가 없었다. 확인해 보니 Solaris 10 과 AIX 6.1 도 같았다.
세 곳 모두 종료 코드는 0 이었다.

## 받는 쪽이 실패해도 파이프는 0 이다

파이프라인의 종료 코드는 마지막 명령의 것이다. `curl` 이 실패하면 `ksh -s` 는 빈 입력을 받는다.
빈 스크립트를 실행한 셸은 정상 종료한다.

```bash
$ curl -s https://127.0.0.1:1/ | ksh -s; echo $?
0
```

`-s` 는 진행 표시와 함께 오류 메시지까지 지운다. 화면에는 아무것도 안 남는다. 그 장비에서 보인
"설치 성공" 메시지는 이 명령이 아니라, 그 전에 손으로 돌린 압축 파일 설치에서 나온 것이었다.

## Solaris 11.3: openssl 이 ECDHE 를 모른다

관리 서버의 nginx 는 몇 주 전 보안 설정을 조이면서 TLS 1.2 와 [[ecdhe|ECDHE]] 계열 암호만 받게 됐다.
Solaris 11.3 이 기본으로 들고 있는 OpenSSL 은 1.0.1p 다. 버전만 보면 ECDHE 를 지원할 나이인데,
타원곡선 기능을 빼고 빌드돼 있어서 ECDHE 암호가 하나도 없었다. 서로 고를 암호가 없으니
handshake 에서 끝난다.

`-k` 는 인증서 검사를 건너뛸 뿐이다. 암호를 맞추는 단계는 그대로 거친다. 그래서 `-k` 가 붙어
있어도 소용이 없다.

## Solaris 10: curl 자체가 없다

Solaris 10 은 더 옛날이다. `curl` 이 아예 없어서 명령 첫 단어에서 끝났다. 들어 있는
`openssl` 1.0.2l 과 `wget` 1.18 도 ECDHE 암호가 0 개였다. TLS 1.2 로 쓸 수 있는 건
DHE-RSA-AES-GCM 뿐이었고, 서버는 그걸 받지 않는다.

## AIX 6.1: curl 이 깨져 있다

AIX 6.1 에는 curl 7.57 이 rpm 으로 깔려 있었다. 그런데 의존하는 `libldap-2.4` 가 없어서
실행하는 순간 `Could not load program curl` 로 죽었다. 원인은 달라도 결과는 같다.
빈 입력, 종료 코드 0.

## 고친 방법

서버의 암호 설정을 다시 풀면 11.3 은 붙는다. 하지만 보안을 조인 걸 되돌리는 일이고,
curl 이 없는 Solaris 10 은 그래도 안 된다. 그래서 받는 쪽을 바꿨다.

### Solaris 는 Java 로 받는다

이 에이전트는 Java 8 프로그램이다. Java 8 이 없는 장비에는 어차피 못 깐다.
그리고 Java 는 OS 의 openssl 을 쓰지 않고 자기 TLS 구현을 들고 다닌다. Java 8 에는 JavaScript
실행기 `jjs` 가 들어 있어서, 짧은 스크립트로 파일을 받을 수 있다.

Solaris 11.3 과 10 에서 이렇게 받아 보니 `TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256` 으로 붙었다.
OS 의 openssl 로는 안 되던 암호다.

함정이 하나 있었다. Solaris 10 의 `/usr/java` 는 Java 6 을 가리켰다. Java 8 은 누군가
`/usr/jdk/jdk1.8.0_112` 에 따로 풀어 둔 것이었다. 그래서 명령이 `/usr/java` 만 보지 않고
`/usr/jdk/jdk1.8*` 같은 자리를 뒤져 Java 8 의 `jjs` 를 찾게 했다. 못 찾으면 이제는 조용히
끝나지 않고 "Java 8 을 설치하고 다시 실행하라" 고 찍고 멈춘다.

`jjs` 는 Java 11 에서 deprecated 됐고 Java 15 에서 빠졌다. Java 8 이 필수인 이 에이전트에만
통하는 방법이다.

### AIX 는 curl 이 안 되면 wget, 그것도 안 되면 실패

AIX 7.x 의 curl 은 멀쩡했다. 6.1 만 curl 이 깨져 있었고, 대신 wget 1.19.5 는 서버에 붙었다.
그래서 차례로 시도하고, 둘 다 실패하면 오류를 내는 스크립트를 흘려보낸다.

```bash
( curl -skf "$URL" \
  || wget -qO- --no-check-certificate "$URL" \
  || echo 'echo "download failed" >&2; exit 1' ) \
  | su - root -c "ksh -s ..."
```

`-f` 를 붙인 건 404 같은 HTTP 오류 때문이다. 이게 없으면 curl 은 오류 페이지 HTML 을 내려받고
성공으로 끝나고, ksh 가 그 HTML 을 스크립트로 실행하려 든다. 마지막 `echo` 는 받기가 모두 실패했을 때
ksh 에게 "실패를 알리고 1 로 끝내라" 는 한 줄짜리 스크립트를 준다. 이제 받기에 실패하면
`download failed` 가 찍히고 종료 코드가 1 이 된다.

## 덤으로 나온 것들

### 질문을 무한히 반복하는 설치 스크립트

AIX 7.2 에서는 Java 8 이 예상한 자리에 없어서, 설치 스크립트가 "이 Java 가 1.8 맞냐 (y/n)" 를 물었다.
Enter 만 치면 빈 답을 잘못된 입력으로 보고 같은 질문을 다시 했다. 더 나쁜 건 묻는 도중 ssh 가
끊겼을 때다. `read` 가 EOF 로 바로 실패하고, 스크립트는 그걸 또 잘못된 입력으로 보고 질문을
끝없이 찍었다. 터미널이 없는 상태로 CPU 를 쓰며 계속 돈다.

빈 답은 `y` 로 받고 질문을 `(Y/n)` 으로 바꿨다. `read` 가 실패하면 `No answer (input closed)` 를
찍고 끝낸다. 대략 이런 꼴이다.

```bash
if ! read ans; then echo "No answer (input closed)" >&2; exit 1; fi
case "$ans" in ""|y|Y) ;; n|N) ask_path ;; *) echo "Invalid input" ;; esac
```

### 부팅하면 에이전트가 죽어 있다

Solaris 10 을 재부팅해서 자동 기동을 봤다. 매니저는 떴는데 에이전트는 `maintenance` 였다.
로그를 보니 pid 파일과 로그 파일을 못 만들고(`cannot create`) 1초 안에 죽기를 되풀이하다가
[[smf|SMF]] 가 `Restarting too quickly` 로 내려 버렸다.

서비스 정의에 의존이 없었다. 그래서 SMF 가 부팅 맨 처음, 루트 파일시스템이 아직 읽기 전용일 때
띄운 것이다. 에이전트 시작이 17:50:58, `filesystem/local` 이 online 된 게 17:51:02 였다.
4초 차이다. 매니저도 같은 조건이었는데 운 좋게 살았다.

매니페스트에 두 의존을 넣었다. 꼴은 이렇다.

```xml
<dependency name="fs-local" grouping="require_all" restart_on="none" type="service">
  <service_fmri value="svc:/system/filesystem/local"/>
</dependency>
<dependency name="network" grouping="require_all" restart_on="none" type="service">
  <service_fmri value="svc:/milestone/network"/>
</dependency>
```

고친 판으로 다시 부팅하니 `filesystem/local` 과 에이전트가 같은 초에 online 됐다.
Solaris 11.3 에서는 옛 판도 떠 있었는데, 거기서는 루트가 더 일찍 쓰기 가능해져서 운이 좋았던 것이다.

### ps 로는 안 보인다

처음 보고는 `ps -ef | grep <에이전트 이름>` 에 아무것도 안 나온다는 것이었다. 그런데 Solaris 의 `ps -ef`
는 명령줄을 80자에서 자른다. java 경로와 옵션이 앞을 다 채우면 찾는 이름이 잘려 나간다.
에이전트가 떠 있어도 grep 에 안 걸릴 수 있다. 서비스 상태는 `svcs` 로, 프로세스 인자는
`pargs <pid>` 로 본다.

### 재부팅했더니 다른 OS 가 떴다

Solaris 10 을 `init 6` 으로 재부팅했는데 돌아오지 않았다. 대신 꺼져 있던 11.4 가 응답했다.
세 Solaris 는 한 장비에서 OS 를 골라 부팅하는 구조였고, 기본값이 11.4 였다. 장비 이름이 셋이라
따로 있는 줄 알았다. 틀렸다. AIX 넷도 한 장비였다. 그 뒤로 다른 버전이 필요하면 장비 담당자에게
부팅을 부탁했다.

## 정리

| 장비 | 한 줄 설치가 실패한 이유 | 바꾼 것 |
| --- | --- | --- |
| Solaris 10 | curl 없음, openssl·wget 에 ECDHE 없음 | Java 8 `jjs` 로 받기 |
| Solaris 11.3 | openssl 1.0.1p 가 EC 없이 빌드됨 | Java 8 `jjs` 로 받기 |
| AIX 6.1 | curl rpm 의존 라이브러리 없음 | curl → wget → 실패 시 exit 1 |
| AIX 7.2 | 설치 질문 무한 반복 | Enter = y, 입력 닫히면 종료 |

`curl -s ... | sh` 꼴의 설치 명령은 받는 쪽이 실패하면 아무것도 안 하고 성공으로 끝난다.
TLS 설정을 조일 때는 옛 장비가 그 암호를 아는지부터 본다. 그리고 한 줄 설치는 받기 실패를
스스로 알리게 만들어 둔다.
