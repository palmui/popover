import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/link.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('preview is keyboard accessible, resolves relative URLs, isolates new tabs and restores focus',async({page})=>{
 const anchor=page.getByRole('link',{name:'Documentation'}),popup=page.getByRole('group',{name:'Preview'});
 await expect(anchor).toHaveAttribute('rel','nofollow noopener');await page.keyboard.press('Tab');await expect(anchor).toBeFocused();
 await expect(popup).toBeVisible();await expect(popup.locator('a')).toHaveAttribute('href',/\/docs\?x=1$/);
 await popup.getByRole('button',{name:'Copy'}).focus();await page.keyboard.press('Escape');
 await expect(popup).toHaveCount(0);await expect(anchor).toBeFocused();
 await anchor.hover();await expect(popup).toBeVisible();await page.locator('#outside').click();await expect(popup).toHaveCount(0);
});
test('preview excludes unsupported protocols, copies the actual URL and cleans up pending work',async({page})=>{
 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}});});
 const anchor=page.getByRole('link',{name:'Documentation'}),popup=page.getByRole('group',{name:'Preview'});
 await anchor.hover();await expect(popup).toBeVisible();await popup.getByRole('button',{name:'Copy'}).click();
 await expect(popup.getByRole('status')).toHaveText('Copied');expect(await page.evaluate(()=>window.copied)).toContain('/docs?x=1');
 await page.evaluate(()=>window.api.link.update({href:'mailto:hello@example.test'}));
 await expect(popup).toHaveCount(0);await expect(page.getByRole('button',{name:'Preview'})).toHaveCount(0);
 await page.evaluate(()=>window.api.link.update({href:'/new'}));await anchor.hover();
 await page.evaluate(()=>{window.api.link.destroy();window.api.link.destroy();});
 await expect(anchor).toHaveCount(0);await expect(popup).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});
