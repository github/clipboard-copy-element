import {assert} from '@open-wc/testing'
import {copyNode, copyText} from '../src/clipboard.ts'

describe('clipboard helpers', function () {
  const nativeNavigator = window.navigator
  let navigatorDescriptor
  let execCommand
  let createRange
  let getSelection
  let selection
  let marker

  function useClipboard(clipboard) {
    const replacement = {userAgent: nativeNavigator.userAgent}
    if (clipboard) replacement.clipboard = clipboard
    Object.defineProperty(window, 'navigator', {configurable: true, value: replacement})
  }

  beforeEach(function () {
    document.body.innerHTML = ''
    navigatorDescriptor = Object.getOwnPropertyDescriptor(window, 'navigator')
    execCommand = document.execCommand
    createRange = document.createRange
    getSelection = window.getSelection
    selection = window.getSelection()
    selection.removeAllRanges()
    useClipboard()
    document.execCommand = () => true
    marker = document.createElement('span')
    marker.textContent = 'sample'
    document.body.appendChild(marker)
  })

  afterEach(function () {
    Object.defineProperty(window, 'navigator', navigatorDescriptor)
    document.execCommand = execCommand
    document.createRange = createRange
    window.getSelection = getSelection
    selection.removeAllRanges()
    document.body.innerHTML = ''
  })

  function assertClean() {
    assert.deepEqual([...document.body.children], [marker])
    assert.equal(selection.rangeCount, 0)
  }

  async function failureOf(action) {
    let pending
    assert.doesNotThrow(() => {
      pending = action()
    })
    assert.instanceOf(pending, Promise)
    try {
      await pending
    } catch (error) {
      return error
    }
    return assert.fail('Expected the copy operation to reject')
  }

  for (const [name, copy] of [
    ['copyText', () => copyText('sample')],
    ['copyNode', () => copyNode(marker)],
  ]) {
    it(`${name} cleans up after a successful fallback`, async function () {
      let calls = 0
      document.execCommand = command => {
        calls++
        assert.equal(command, 'copy')
        assert.equal(selection.toString(), 'sample')
        return true
      }

      await copy()

      assert.equal(calls, 1)
      assertClean()
    })

    it(`${name} rejects when the fallback command returns false`, async function () {
      document.execCommand = () => false

      const error = await failureOf(copy)

      assert.instanceOf(error, Error)
      assert.match(error.message, /copy/i)
      assertClean()
    })

    it(`${name} rejects and cleans up when the fallback command throws`, async function () {
      const expected = new Error('command failed')
      document.execCommand = () => {
        throw expected
      }

      assert.strictEqual(await failureOf(copy), expected)
      assertClean()
    })

    it(`${name} rejects and cleans up when range creation throws`, async function () {
      const expected = new Error('range failed')
      document.createRange = () => {
        throw expected
      }

      assert.strictEqual(await failureOf(copy), expected)
      assertClean()
    })

    it(`${name} rejects and removes its temporary node when no selection is available`, async function () {
      window.getSelection = () => null

      assert.instanceOf(await failureOf(copy), Error)
      assertClean()
    })

    it(`${name} keeps using the modern Clipboard API`, async function () {
      let copied
      useClipboard({
        writeText(text) {
          copied = text
          return Promise.resolve()
        },
      })
      document.execCommand = () => assert.fail('The fallback should not run')

      await copy()

      assert.equal(copied, 'sample')
      assertClean()
    })

    it(`${name} propagates modern Clipboard API errors without falling back`, async function () {
      const expected = new Error('clipboard denied')
      useClipboard({
        writeText() {
          return Promise.reject(expected)
        },
      })
      document.execCommand = () => assert.fail('The fallback should not run')

      assert.strictEqual(await failureOf(copy), expected)
      assertClean()
    })
  }
})
