# Clean Fixture

This directory contains source files with no secrets. Scanning it should
produce zero findings and exit with code 0.

Use environment variables for configuration:

```js
const token = process.env.SERVICE_TOKEN;
```
