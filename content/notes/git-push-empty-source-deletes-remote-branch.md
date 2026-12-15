---
title: "git push origin $(...):refs/heads/X 는 $(...) 가 비면 원격 브랜치를 지운다"
date: 2026-12-03T11:11:51+09:00
draft: false
tags: ["git", "zsh", "shell", "삽질"]
summary: "commit-tree로 만든 커밋을 git log --all 로 찾아 push했다. 어떤 ref에도 안 걸린 커밋이라 결과가 비었고, 빈 소스 refspec이 삭제 명령이 됐다. 원격 브랜치가 8초 동안 사라졌다."
---

## 무슨 일이

작업 트리를 건드리지 않으려고 `git commit-tree` 로 커밋을 만들고 원격 브랜치에 바로 올리려 했다. 첫 push는 이렇게 했다.

```bash
C=$(git commit-tree $TREE -p $BASE -F msg)
git push origin $C:refs/heads/release
```

```
error: src refspec 3f1c9a0...b27eefs/heads/release does not match any
```

커밋 해시 뒤에 `efs/heads/release` 가 붙어 있다. `:r` 이 사라졌다.
그래서 커밋을 메시지로 다시 찾아 push했다.

```bash
git push origin $(git log --all --format=%H -1 --grep='알림을 넣는다'):refs/heads/release
```

```
To https://github.com/<org>/<repo>.git
 - [deleted]           release
```

원격 `release` 브랜치가 지워졌다. 바로 이전 커밋으로 브랜치를 다시 만들었고, 사라져 있던 시간은 8초였다. 그 사이 다른 push는 없었다.

## 원인

두 가지가 겹쳤다.

첫 번째는 zsh다. zsh는 `$C:r` 의 `:r` 을 수식어로 읽는다. `:r` 은 확장자를 떼는 수식어라서 `$C` 를 바꾸고(해시엔 `.` 이 없어서 그대로) 콜론과 `r` 을 먹는다. bash는 `:r` 을 글자 그대로 둔다. 이건 push가 실패하고 끝나서 해가 없었다.

두 번째가 브랜치를 지웠다. `git commit-tree` 는 커밋 객체만 만들고 어떤 ref도 옮기지 않는다. `git log --all` 은 ref에서 닿는 커밋만 걷는다. 방금 만든 커밋은 어디에도 매달려 있지 않아서 `--grep` 이 아무것도 못 찾았고, `$(...)` 는 빈 문자열이 됐다. 그러면 명령은 이렇게 된다.

```bash
git push origin :refs/heads/release
```

소스가 빈 refspec은 git에서 "이 원격 ref를 지워라"는 뜻이다. `git push origin --delete release` 와 같다.

원격의 기본 브랜치였다면 git이 거절했을 것이다(`receive.denyDeleteCurrent`). 지워진 건 기본 브랜치가 아니었다.

## 재현

```bash
cd "$(mktemp -d)"
git init -q --bare remote.git
git init -q -b main work && cd work
git commit -q --allow-empty -m base
git remote add origin ../remote.git
git push -q origin main main:release

C=$(git commit-tree $(git write-tree) -p HEAD -m "새 커밋")

# 1) zsh: :r 수식어가 콜론과 r을 먹는다
git push origin $C:refs/heads/release
# error: src refspec ad3d855...dadefs/heads/release does not match any

# 2) commit-tree 커밋은 --all 에 안 잡힌다 → 빈 소스 → 삭제
echo "[$(git log --all --format=%H -1 --grep='새 커밋')]"   # []
git push origin $(git log --all --format=%H -1 --grep='새 커밋'):refs/heads/release
#  - [deleted]         release

# 중괄호로 막으면 된다
git push origin "${C}:refs/heads/release"
```

1번은 zsh에서만 그렇다. 2번은 셸과 상관없다.

## 그래서

- refspec 안에서 변수를 쓸 땐 `"${C}:refs/heads/X"` 처럼 중괄호와 따옴표로 감싼다. zsh의 `:r` `:h` `:t` `:e` 수식어를 막는다.
- push 대상을 `$(...)` 로 만들지 않는다. 꼭 써야 하면 먼저 변수에 받고 비었는지 본다.
  ```bash
  C=$(git log ...); [ -n "$C" ] || { echo "커밋 못 찾음"; exit 1; }
  ```
- `commit-tree` 로 만든 커밋은 해시를 바로 변수에 받아 두고 그걸 쓴다. 나중에 `git log --all` 로 다시 찾으려 하지 않는다.

## 한 줄

> `git push origin <뭔가>:refs/heads/X` 에서 `<뭔가>` 가 변수나 `$(...)` 면, 비었을 때 그 줄은 브랜치 삭제 명령이다.
