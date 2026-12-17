---
name: git-ignore-attributes
description: 项目 .gitignore 与 .gitattributes 规范化技能。给新建/孵化项目补齐跨平台一致的 .gitattributes（LF 换行 + 二进制标记）与基础 .gitignore（依赖/构建产物/环境配置/Worktree/IDE/OS/日志）。触发词：gitignore、.gitignore、gitattributes、.gitattributes、换行符、LF/CRLF、跨平台、忽略文件、初始化项目、worktree 忽略。
tags:
  - git
  - gitignore
  - gitattributes
  - cross-platform
metadata:
  author: dsh
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - seagull
  risk_level: low
---

# 项目 .gitignore 与 .gitattributes 规范化

本技能只在「新建 / 孵化项目、换行符不一致、需要补充忽略规则」时按需读取，提供跨平台一致的 `.gitattributes` 与基础 `.gitignore` 模板。

## 1. 触发场景

- 新建 / 孵化项目，需要初始化 `.gitattributes` 与 `.gitignore`。
- 跨平台换行符不一致（LF vs CRLF）导致 diff 噪声或冲突。
- 需要补充 Worktree 目录（`.worktrees/`）等忽略规则。

## 2. .gitattributes（跨平台一致性）

项目根目录应配置 `.gitattributes`：

```gitattributes
# 文本文件强制 LF 换行
*.ts text eol=lf
*.tsx text eol=lf
*.js text eol=lf
*.jsx text eol=lf
*.json text eol=lf
*.md text eol=lf
*.yml text eol=lf
*.yaml text eol=lf
*.css text eol=lf
*.html text eol=lf
*.sh text eol=lf

# 显式标记二进制文件
*.png binary
*.jpg binary
*.jpeg binary
*.gif binary
*.ico binary
*.woff binary
*.woff2 binary
*.ttf binary
*.eot binary
```

## 3. .gitignore（基础规范）

孵化项目的 `.gitignore` 应至少包含：

```gitignore
# 依赖
node_modules/

# 构建产物
dist/
build/

# 环境配置
.env
.env.local
.env.*.local

# Worktree
.worktrees/

# IDE
.idea/
.vscode/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# 日志
*.log
logs/
```

## 4. 红线与检查点

- 创建 Worktree 前，先验证 `.worktrees/` 已被 `.gitignore` 忽略（`git check-ignore .worktrees/`）。
- `.gitignore` 不得放行敏感信息（`.env`、密钥等）。
- 按项目实际需要增删规则，不盲目全量复制。
