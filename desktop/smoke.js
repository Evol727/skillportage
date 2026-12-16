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
}
