---
title: "claude -p 에 --- 로 시작하는 프롬프트를 넘기면 옵션으로 읽혀 바로 죽는다"
date: 2026-12-18T17:10:53+09:00
draft: false
tags: ["claude-code", "cli", "launchd"]
summary: "커맨드 파일에 front matter 를 붙였더니 -p \"$(cat file)\" 로 돌던 예약 작업이 2주 넘게 조용히 실패했다."
---

## 무슨 일이

[[launchd]] 로 매일 아침 돌리는 SteamGifts 세더가 12월 2일부터 아무것도 예약하지 않았다.
launchd 쪽은 매일 09:30 에 정상 실행됐고 로그 파일도 매일 생겼다. 로그 내용은 이랬다.

```
[2026-12-18 09:30:05] 세더 시작
error: unknown option '---
description: SteamGifts 일일 스케줄러
...
[2026-12-18 09:30:05] 세더 완료
```

시작과 완료가 같은 초에 찍혀 있다. claude 가 프롬프트를 받기도 전에 끝났다.

## 원인

실행 스크립트는 커맨드 파일 내용을 그대로 인자로 넘기고 있었다.

```bash
claude -p "$(cat "$HOME/.claude/commands/steamgifts-seeder.md")" --chrome ...
```

이 파일 맨 앞에 `description`, `model` 을 담은 YAML front matter(`---`)를 추가한 게 12월 1~3일 사이였다.
인자가 `-` 로 시작하니 CLI 파서는 이것을 프롬프트가 아닌 옵션으로 해석했고, 모르는 옵션이라 에러를 내고 끝났다.
[[옵션 종료 구분자]] 가 없으면 따옴표로 묶어도 소용없다. 따옴표는 셸 단어 분리만 막을 뿐이고, 프로그램이 받는 argv 는 똑같이 `---...` 다.

종료 코드가 0 이 아니어도 `| tee` 파이프라인 뒤에 `echo "완료"` 가 이어져 있어서, 로그만 보면 정상 종료처럼 보였다.

## 재현

```bash
claude -p $'---\nhi'
# error: unknown option '---
# hi'

claude -p -- $'---\nReply with just OK'      # OK
printf -- '---\nReply with just OK' | claude -p   # OK
```

Claude Code 2.1.352 에서 확인했다.

## 그래서

두 스크립트 모두 파일을 stdin 으로 넘기게 바꿨다. 파일 내용이 무엇으로 시작하든 인자 파싱을 거치지 않는다.

```bash
claude -p < "$HOME/.claude/commands/steamgifts-seeder.md" --chrome --dangerously-skip-permissions
```

## 한 줄

파일 내용을 CLI 인자로 넘기는 스크립트를 보면 stdin 으로 바꾸거나 앞에 `--` 를 붙인다. 예약 작업 로그에서 시작과 완료 시각이 같으면 본 작업이 실행되지 않은 것이다.
