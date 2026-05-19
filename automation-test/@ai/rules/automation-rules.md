# Automation Rules

# Test case tag
- follow manual test case and put the tags into the test case. Example: 

```
test('valid login flow definition', {tags: ['@smoke', '@login_1_001']} async ({ loginPage }) => {
    test.skip(
      true,
      'Enable when test credentials and post-login assertion target are available.',
    );

    await loginPage.login('qa@example.test', 'valid-password');
  });
```