---
title: "CSS Modules"
date: 2026-12-01T16:01:33+09:00
draft: false
tags: ["css", "frontend", "build"]
summary: "CSS 파일의 클래스 이름을 빌드 때 파일 단위로 고유하게 바꿔 주는 방식"
altnames: ["css-modules", "CSS 모듈", "module.css"]
---

CSS Modules 는 CSS 파일 하나를 모듈로 취급해, 그 안의 클래스 이름을 빌드 때 다른 파일과 겹치지 않는 이름으로 바꿔 주는 방식이다.

## 무엇인가

`Item.module.css` 에 `.article` 을 쓰고 컴포넌트에서 `styles.article` 로 가져다 쓴다. 번들러가 실제 클래스 이름을 만들어 CSS 와 HTML 양쪽에 같은 값을 넣는다. 덕분에 서로 다른 컴포넌트가 `.article` 을 각자 써도 충돌하지 않는다.

만들어지는 이름의 모양은 번들러 설정(webpack `css-loader` 의 `localIdentName`, Vite 의 `generateScopedName` 등)이 정한다.

| 설정 예 | 결과 |
| --- | --- |
| `[name]__[local]__[hash:5]` | `DetailItem__article__a1B2c` |
| `[name]_[local]__[hash:5]` | `SkeletonListSymbol-module_article__vQHQ-` |
| `[hash:6]_[local]` | `YUdvEa_article` |

## 알아둘 것

- 생성된 클래스 이름은 공개 인터페이스로 볼 수 없다. 사이트 운영자는 설정 한 줄로 이름 규칙 전체를 바꿀 수 있고, CSS 내용만 바뀌어도 해시가 달라진다.
- 바깥에서 그 페이지를 긁거나 자동화할 때 `[class*="DetailItem"]` 같은 부분일치는 해시 접미사만 바뀌는 동안에는 버틴다. 모듈 이름 자리까지 해시가 되면 걸릴 글자가 남지 않는다.
- 빌드와 무관하게 남는 것을 잡는 편이 오래간다. `href` 의 경로, `data-*` 속성, 화면에 보이는 텍스트, ARIA 역할이 그렇다.
- 한 페이지 안에서도 이름 규칙이 섞여 있을 수 있다. 공용 컴포넌트 패키지는 자기 빌드에서 이름이 굳어 오고, 앱 쪽 컴포넌트만 앱 빌드 설정을 따른다.
