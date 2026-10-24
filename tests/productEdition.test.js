import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  DEFAULT_EDITION,
  getProductEdition,
  listProductEditions,
  validateProductEditions
} = require('../src/shared/productEdition.js')

describe('product edition configuration', () => {
  it('provides the two isolated products', () => {
    const editions = listProductEditions()
    expect(editions.map(item => item.edition)).toEqual(['counselor', 'cadre'])
  })

  it('keeps app identity, data directory, updater and entry separate', () => {
    const counselor = getProductEdition('counselor')
    const cadre = getProductEdition('cadre')
    expect(counselor).toMatchObject({
      productName: '辅导员工作平台',
      appId: 'com.edu.workbench',
      userDataName: 'edu-workbench',
      mainEntry: 'src/main/index.js',
      rendererEntry: 'index.html'
    })
    expect(cadre).toMatchObject({
      productName: '本地班干部工作平台',
      appId: 'com.edu.workbench.cadre',
      userDataName: 'class-cadre-workbench',
      mainEntry: 'src/main/cadre.js',
      rendererEntry: 'cadre.html'
    })
    for (const key of ['appId', 'userDataName', 'releaseRepo', 'updateBaseUrl', 'mainEntry', 'rendererEntry']) {
      expect(counselor[key]).not.toBe(cadre[key])
    }
  })

  it('defaults to counselor but rejects unknown editions', () => {
    expect(DEFAULT_EDITION).toBe('counselor')
    expect(getProductEdition('').edition).toBe('counselor')
    expect(() => getProductEdition('school')).toThrow(/未知产品形态/)
  })

  it('passes structural validation and exposes immutable values', () => {
    expect(validateProductEditions()).toEqual({ ok: true })
    const counselor = getProductEdition('counselor')
    expect(Object.isFrozen(counselor)).toBe(true)
  })
})
