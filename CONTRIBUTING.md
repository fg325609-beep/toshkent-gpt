# Hissa qo‘shish / Contributing

ToshkentGPT is an Uzbek-language AI assistant for the web and Telegram. Contributions that improve reliability, accessibility, documentation, and the Uzbek-language experience are welcome.

## Boshlash / Getting started

1. Read the project overview and setup instructions in [README.md](README.md).
2. Create your own branch for a focused change.
3. Keep changes small and explain the problem they solve.
4. For a new feature or a larger change, open an issue first so the approach can be discussed.

## Kod va xavfsizlik / Code and security

- Never commit API keys, passwords, tokens, user data, or a populated `.env.local` file.
- Keep `.env.example` limited to variable names and safe example values.
- If a change adds or removes an environment variable, update `.env.example` and explain the change.
- Avoid including private conversations or personal information in bug reports and screenshots.

## Tekshirish / Checks

Before opening a pull request, run the relevant checks when you can:

```bash
npm run lint
npm run build
```

If you cannot run a check, say so in the pull request. For changes to `local-worker/`, include any relevant Python checks and the steps needed to reproduce the change.

## Pull request / O‘zgarish yuborish

Include:

- what changed and why;
- how you checked it;
- screenshots for visible UI changes, if useful;
- documentation updates for user-facing changes.

For user-facing Uzbek text, keep the wording clear and respectful. Do not claim a feature works in production unless it has been checked there.

## Til / Language

You may write issues and pull requests in Uzbek or English. Uzbek is welcome; add an English summary when it helps contributors who do not speak Uzbek.
