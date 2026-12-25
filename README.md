# model-router

A Claude Code plugin (function hooks) that adds two tools:

- `digest`: a cheaper model with its own fresh context reads files or text and returns only a short answer.
- `ask`: runs a self-contained text task (commit message, classify, rewrite, summarize) on a cheaper model.

`model` is `haiku`, `sonnet` or `auto`. With `auto`, an optional local [Kev](https://github.com/TmRxJD/kritic) decision server on `127.0.0.1:8090` or `:8089` picks the tier. If neither answers, a size-based rule is used. File reads go through Claude Code's `Read` permission check.

## Install

```sh
claude plugin marketplace add TmRxJD/claude-model-router
claude plugin install model-router@model-router
```

Function hooks need a Claude Code version that supports them.

## Test

```sh
claude plugin test plugins/model-router
```
