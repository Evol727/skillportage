// Runs in the hidden renderer only with the isolated --smoke-test profile.
export async function smokeTest() {
  const get = (selector) => {
    const element = document.querySelector(selector)
    if (!element || element.disabled) throw Error('Unavailable control: ' + selector)
    return element
  }
  const click = async (selector) => {
    get(selector).click()
    while (document.body.classList.contains('busy'))
      await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const updates = () => document.querySelectorAll('.result.update').length
  const initial = updates()
  if (!initial) throw Error('Missing demo updates')
  await click('.stat.update')
  await click('.result.update')
  await click('dialog[open] .dialog-footer .primary')
  await click('#actions .primary')
  await click('dialog[open] .dialog-footer .primary')
  if (updates() !== initial - 1) throw Error('Update check failed')
  await click('.side-bottom .nav')
  await click('dialog[open] .dialog-footer .primary')
  if (updates() !== initial) throw Error('Undo check failed')
  await click('#project')
  get('#personal')
  await click('.result.conflict')
  get('dialog.compare .split pre')
  if (!document.querySelector('dialog .primary').disabled)
    throw Error('Missing replacement consent')
  await click('dialog input[type=checkbox]')
  await click('dialog .primary')
  if (document.querySelector('.result.conflict')) throw Error('Conflict not replaced')
  await click('#history')
  await click('dialog .primary')
  await click('dialog .primary')
  get('.result.conflict')
  await click('#doctor')
  get('.stat.blocked')
  await click('#personal')
  get('#pending')
}
