import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('native popover positions, restores focus on Escape and cleans up owned attributes',async({page})=>{
 const trigger=page.locator('#trigger'), panel=page.locator('#panel');
 await trigger.click();
 await expect(panel).toBeVisible();
 await expect(page.getByRole('textbox',{name:'Name'})).toBeFocused();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 expect(await panel.evaluate(el=>el.matches(':popover-open'))).toBe(true);
 await page.keyboard.press('Escape');
 await expect(panel).toBeHidden(); await expect(trigger).toBeFocused();
 await trigger.click(); await page.locator('#outside').click(); await expect(panel).toBeHidden(); await expect(page.locator('#outside')).toBeFocused();
 await page.evaluate(()=>window.popover.destroy());
 await expect(trigger).not.toHaveAttribute('aria-expanded'); await expect(panel).not.toHaveAttribute('popover');
});
test('tooltip escapes text, preserves description, dismisses and disposes',async({page})=>{
 const trigger=page.locator('#tip');
 await trigger.focus();
 const tip=page.getByRole('tooltip'); await expect(tip).toBeVisible(); await expect(tip).toHaveText('<safe>');
 expect(await trigger.getAttribute('aria-describedby')).toContain('hint');
 await page.keyboard.press('Escape'); await expect(tip).toBeHidden();
 await page.evaluate(()=>{window.tooltip.dispose();window.tooltip.dispose();});
 await expect(trigger).toHaveAttribute('aria-describedby','hint'); await expect(page.locator('.palm-ui-tooltip')).toHaveCount(0);
});

test('native dropdown skips disabled items, wraps and restores focus',async({page})=>{
 const trigger=page.locator('#menu-trigger');await trigger.click();
 const menu=page.getByRole('menu');await expect(menu).toBeVisible();
 await expect(page.getByRole('menuitem',{name:'Edit'})).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(page.getByRole('menuitem',{name:'<Delete>'})).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(page.getByRole('menuitem',{name:'Edit'})).toBeFocused();
 await page.keyboard.press('Enter');await expect(menu).toBeHidden();await expect(trigger).toBeFocused();
 expect(await page.evaluate(()=>window.chosen)).toEqual([['edit','menu-trigger']]);
 await trigger.click();await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
});
test('context-only trigger and disposal preserve caller markup and attributes',async({page})=>{
 const trigger=page.locator('#menu-second');await trigger.click();await expect(page.getByRole('menu')).toBeHidden();
 await trigger.click({button:'right'});await expect(page.getByRole('menu')).toBeVisible();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('End');await page.keyboard.press('Enter');
 expect(await page.evaluate(()=>window.chosen)).toEqual([['delete','menu-second']]);
 await page.evaluate(()=>{window.unbind();window.menu.destroy();window.menu.destroy();});
 await expect(page.locator('#menu-trigger')).not.toHaveAttribute('aria-haspopup');
 await expect(trigger).not.toHaveAttribute('aria-expanded');
 await expect(page.locator('#menu-host')).toBeAttached();
 await expect(page.locator('.palm-ui-dropdown-menu')).toHaveCount(0);
});

test('native dropdown renders optional decorative icons without changing accessible item labels',async({page})=>{
 await page.evaluate(()=>window.menu.update({renderIcon:(item,document)=>{if(item.id!=='edit')return null;const icon=document.createElement('span');icon.textContent='✎';return icon;}}));
 await page.locator('#menu-trigger').click();
 const edit=page.getByRole('menuitem',{name:'Edit',exact:true});
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveAttribute('aria-hidden','true');
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveText('✎');
 await expect(page.getByRole('menuitem',{name:'<Delete>'}).locator('.palm-ui-dropdown-menu__icon')).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.locator('#menu-trigger').click();
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveCount(1);
});
