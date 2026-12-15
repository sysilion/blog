---
title: "누름 영역을 넓히는 ::after 는 단추에 position 이 없으면 옆 칸을 덮는다"
date: 2026-12-04T11:47:29+09:00
draft: false
tags: ["css", "playwright", "삽질"]
summary: "20px 아이콘 단추의 누름 영역을 ::after 로 24px 까지 넓혔는데, 단추에 position 이 없어 ::after 가 위쪽 칸(77×70px) 크기로 커졌다. 옆 글자를 눌러도 단추가 눌렸다."
---

## 무슨 일이

알림 목록 한 줄에 「읽음」 아이콘 단추(20×20px)가 있다. 작은 아이콘 단추는 공통 클래스 하나로 누름 영역만 24×24px 이상으로 넓혀 쓴다.

```css
.hit::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 24px);
  height: max(100%, 24px);
  transform: translate(-50%, -50%);
}
```

이 단추를 줄 오른쪽 끝에서 시각 옆으로 옮긴 다음부터, 시각 글자에 마우스를 올려도 툴팁이 뜨지 않았다. 시각을 누르면 그 알림이 읽음 처리됐다. [[playwright]] 테스트는 hover 에서 12초를 기다리다 실패했다.

```
locator.hover: Timeout 12000ms exceeded.
  - <button aria-label="읽음으로 표시"> intercepts pointer events
```

## 원인

`position: absolute` 인 요소의 크기와 위치는 가장 가까운 "위치가 정해진 조상"(containing block) 기준이다. `position` 이 `static` 이 아닌 조상이 그것이다. `width: 100%` 도 그 조상의 너비다.

이 클래스는 단추에 `position: relative` 가 있다고 가정하고 만들었다. 그런데 이 단추에는 처음부터 `position` 이 없었다(`static`). 옮기기 전 자리에서는 문제가 드러나지 않았다. 그래서 `::after` 는 단추를 건너뛰고 그 위의 `relative` 칸(시각과 NEW 표시를 세로로 담은 칸)을 기준으로 잡았다. `max(100%, 24px)` 는 그 칸 크기가 됐고, 실제로 77.3×70px 짜리 투명한 판이 시각 글자를 덮었다.

CSS 로는 아무 오류도 나지 않는다. 화면에도 보이지 않는다. 마우스 이벤트만 엉뚱한 곳으로 간다.

## 재현

```html
<div style="position: relative; width: 200px; padding: 8px; border: 1px solid #ccc">
  <span id="time">12-04 10:30:15</span>
  <button class="hit" style="width: 20px; height: 20px">👁</button>
</div>
<style>
.hit::after { content: ""; position: absolute; left: 50%; top: 50%;
  width: max(100%, 24px); height: max(100%, 24px);
  transform: translate(-50%, -50%); }
</style>
```

```js
// 브라우저 콘솔: 시각 글자 한가운데에 무엇이 있나
const r = document.querySelector('#time').getBoundingClientRect();
document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
// → <button class="hit">   (button 에 position: relative 를 주면 → <span id="time">)
```

## 그래서

- 이런 클래스는 단추 쪽에 `position` 이 꼭 있어야 한다. 클래스 안에 `position: relative` 를 같이 넣어 두는 편이 안전하다. 단추를 `absolute` 로 띄워 쓰는 곳이 있어서 우리는 넣지 않고 lint 규칙으로 막았다. 이 클래스를 쓰는 요소에 `relative`·`absolute`·`fixed`·`sticky` 가 없으면 검사가 실패한다.
- 같은 꼴이 두 곳 더 있었다. 지금은 감싼 요소가 `absolute` 라 덮는 것이 없었지만 같이 고쳤다.
- "툴팁이 안 뜬다", "다른 걸 눌렀는데 이게 눌린다"는 증상이면 `elementFromPoint` 로 그 자리에 실제로 누가 있는지부터 본다. 개발자 도구의 요소 강조는 `::after` 의 크기를 바로 보여 주지 않아 놓치기 쉽다.

## 한 줄

> `::after { position: absolute }` 로 누름 영역을 넓히는 클래스는 붙는 요소에 `position` 이 있어야 하고, 없으면 조용히 바깥 칸 크기로 커진다.
