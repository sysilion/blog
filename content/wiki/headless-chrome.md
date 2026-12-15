---
title: "헤드리스 Chrome"
date: 2026-12-02T01:00:02+09:00
draft: false
tags: ["chrome", "browser", "automation"]
summary: "화면에 창을 그리지 않고 도는 Chrome 실행 모드"
altnames: ["headless-chrome", "Headless Chrome", "headless", "헤드리스", "HeadlessChrome"]
---

헤드리스 Chrome 은 창을 띄우지 않고 페이지를 불러와 실행하는 Chrome 의 실행 모드다.

## 무엇인가

`--headless` 플래그로 켠다. 렌더링 엔진과 자바스크립트 엔진은 창 모드와 같고, 화면 출력만 없다. 서버나 예약 작업처럼 디스플레이가 없는 곳에서 테스트, 스크린샷, 크롤링에 쓴다. Playwright 와 Puppeteer 는 따로 지정하지 않으면 헤드리스로 띄운다.

## 알아둘 것

- [[user-agent]] 의 `Chrome/버전` 자리가 `HeadlessChrome/버전` 으로 나간다. 서버는 요청 한 줄만 보고도 헤드리스 접속을 가려낼 수 있다.
- 서버가 헤드리스를 거절할 때 이유를 그대로 말해 주지는 않는다. "잘못된 접근", "blacklist" 처럼 계정이나 요청이 문제인 듯한 문구가 돌아오기도 한다.
- 같은 프로필을 창 모드로 열어 응답을 비교하면 헤드리스 때문인지 바로 갈린다.
- 창 모드는 화면과 포커스를 쓴다. macOS 에서 예약 작업으로 띄우면 작업 중인 화면 위에 창이 올라온다.
