import { expect, test } from '@playwright/test';

import { apiLogin, USERS } from '../support/api';
import { login } from '../support/auth';

/**
 * The employee's course page must show the same start date HR set and the server uses.
 * It once read the date as a UTC moment, so east of UTC (Sri Lanka) every course
 * started — and every lesson unlocked and fell due — a day early on the employee side.
 */
test.describe('Series dates on the employee side', () => {
  test.use({ timezoneId: 'Asia/Colombo' });

  test('EMP-40 a series starts on the same day for the employee as in HR\'s schedule (UTC+5:30)', async ({ page }) => {
    const hr = await apiLogin(USERS.hrAcme, 'e2e-emp40');
    const employees: { id: string; email: string; joinedAt: string; programStartDate: string | null }[] =
      await (await hr.api.get('/employees')).json();
    const priya = employees.find((e) => e.email === USERS.priya)!;
    const programStart = (priya.programStartDate ?? priya.joinedAt).slice(0, 10);

    const courses: { slug: string; phase: number }[] = await (await hr.api.get('/courses')).json();
    const longDate = (iso: string, plusDays: number) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d + plusDays)).toLocaleDateString('en-US', {
        timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
      });
    };

    await login(page, USERS.priya);
    for (const phase of [1, 2]) {
      const course = courses.find((c) => c.phase === phase)!;
      await page.goto(`/dashboard/employee/series/${course.slug}`);
      // "Started on" once the date has passed (E8), "Starts on" before it.
      const day = longDate(programStart, (phase - 1) * 7);
      await expect(page.getByText(new RegExp(`^Start(s|ed) on ${day}$`)), `phase ${phase}`).toBeVisible();
    }
  });
});
