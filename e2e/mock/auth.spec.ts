import { expect, fillLogin, loginSubmit, test, TOKEN_STORAGE_KEY } from '../support/fixtures';
import { MOCK_VERIFICATION_KEY } from '../support/mock-api';
import { SEED_PASSWORD } from '../support/env';

test.describe('routing guards', () => {
  test('root redirects a signed-out user to the login page', async ({ page, api }) => {
    void api;
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  });

  test('protected pages show the login form when signed out', async ({ page, api }) => {
    void api;
    for (const path of ['/dashboard', '/statistics', '/profile']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    }
  });

  test('unknown routes redirect to the dashboard when signed in', async ({ page, signIn }) => {
    await signIn(page, '/no-such-page');
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('login', () => {
  test('valid credentials open the dashboard', async ({ page, api }) => {
    await page.goto('/auth');
    await fillLogin(page, api.user.email, SEED_PASSWORD);
    await loginSubmit(page).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBe('mock-token');
  });

  test('client-side validation blocks empty and malformed input', async ({ page, api }) => {
    await page.goto('/auth');
    await loginSubmit(page).click();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();

    await page.getByLabel('Email Address').fill('not-an-email');
    await loginSubmit(page).click();
    await expect(page.getByText('Please enter a valid email address')).toBeVisible();
    expect(api.requestsTo('POST', '/auth/login/')).toHaveLength(0);
  });

  test('password visibility can be toggled', async ({ page, api }) => {
    void api;
    await page.goto('/auth');
    const password = page.getByLabel('Password', { exact: true });
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('wrong password shows the backend error message', async ({ page, api }) => {
    test.fail(true, 'BUG: backend sends non_field_errors; authStore only reads `detail`, so users see "An unexpected error occurred".');
    await page.goto('/auth');
    await fillLogin(page, api.user.email, 'wrong-password');
    await loginSubmit(page).click();
    await expect(page.getByText('Unable to log in with provided credentials.')).toBeVisible({ timeout: 3000 });
  });

  test('wrong password keeps the user on the login page with an error', async ({ page, api }) => {
    await page.goto('/auth');
    await fillLogin(page, api.user.email, 'wrong-password');
    await loginSubmit(page).click();
    await expect(page.getByText('An unexpected error occurred')).toBeVisible();
    await expect(page).toHaveURL(/\/auth$/);
  });

  test('unverified email explains that verification is needed', async ({ page, api }) => {
    test.fail(true, 'BUG: backend sends non_field_errors ["E-mail is not verified."]; authStore checks `detail` only, so the verify-email hint never shows.');
    api.addUnverifiedAccount('pending@example.com', 'Str0ng-Pass!');
    await page.goto('/auth');
    await fillLogin(page, 'pending@example.com', 'Str0ng-Pass!');
    await loginSubmit(page).click();
    await expect(page.getByText(/verify your email address/i)).toBeVisible({ timeout: 3000 });
  });

  test('verification email can be re-sent after an unverified login', async ({ page, api }) => {
    test.fail(true, 'BUG: the resend button only appears for a verification error, which never shows (see non_field_errors bug above).');
    api.addUnverifiedAccount('pending@example.com', 'Str0ng-Pass!');
    await page.goto('/auth');
    await fillLogin(page, 'pending@example.com', 'Str0ng-Pass!');
    await loginSubmit(page).click();
    await page.getByRole('button', { name: 'Resend verification email' }).click({ timeout: 3000 });
    await page.getByPlaceholder('your@email.com').fill('pending@example.com');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Verification email sent! Check your inbox.')).toBeVisible();
    expect(api.requestsTo('POST', '/auth/registration/resend-email/')[0].body).toEqual({ email: 'pending@example.com' });
  });

  test('session survives a page reload', async ({ page, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  });

  test('an expired token sends the user back to login', async ({ page, api, signIn }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    api.expireToken();
    await page.reload();
    await page.waitForURL(/\/auth$/);
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBeNull();
  });

  test('sign out clears the session', async ({ page, api, signIn }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    expect(api.requestsTo('POST', '/auth/logout/')).toHaveLength(1);
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_STORAGE_KEY)).toBeNull();

    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  });
});

test.describe('registration', () => {
  test.beforeEach(async ({ page, api }) => {
    void api;
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Sign Up' }).first().click();
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
  });

  test('validates names, password strength and confirmation', async ({ page, api }) => {
    const form = page.locator('form');
    await form.getByRole('button', { name: 'Sign Up' }).click();
    await expect(page.getByText('First name is required')).toBeVisible();
    await expect(page.getByText('Last name is required')).toBeVisible();

    await page.getByLabel('Password', { exact: true }).fill('weakpass');
    await page.getByLabel('Confirm Password').fill('different');
    await form.getByRole('button', { name: 'Sign Up' }).click();
    await expect(page.getByText(/at least one uppercase letter/)).toBeVisible();
    await expect(page.getByText("Passwords don't match")).toBeVisible();
    expect(api.requestsTo('POST', '/auth/registration/')).toHaveLength(0);
  });

  test('successful sign-up asks the user to check their email', async ({ page, api }) => {
    await page.getByLabel('First Name').fill('New');
    await page.getByLabel('Last Name').fill('User');
    await page.getByLabel('Email Address').fill('new@example.com');
    await page.getByLabel('Password', { exact: true }).fill('Str0ng-Pass!');
    await page.getByLabel('Confirm Password').fill('Str0ng-Pass!');
    await page.locator('form').getByRole('button', { name: 'Sign Up' }).click();

    await expect(page.getByRole('heading', { name: 'Check Your Email' })).toBeVisible();
    expect(api.requestsTo('POST', '/auth/registration/')[0].body).toMatchObject({
      email: 'new@example.com',
      first_name: 'New',
      last_name: 'User',
      password1: 'Str0ng-Pass!',
      password2: 'Str0ng-Pass!',
    });

    await page.getByRole('button', { name: 'Go to Login' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  });
});

test.describe('email verification link', () => {
  test('a valid key verifies the email', async ({ page, api }) => {
    void api;
    await page.goto(`/verify-email/${MOCK_VERIFICATION_KEY}`);
    await expect(page.getByRole('heading', { name: 'Email Verified!' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to Login' }).click();
    await expect(page).toHaveURL(/\/auth$/);
  });

  test('an invalid key shows a failure with a way back to login', async ({ page, api }) => {
    void api;
    await page.goto('/verify-email/not-a-real-key');
    await expect(page.getByRole('heading', { name: 'Verification Failed' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to Login' })).toBeVisible();
  });
});
