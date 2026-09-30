const { contextBridge, ipcRenderer } = require('electron')

/**
 * 渲染进程唯一可用的原生能力入口。
 * 只暴露白名单方法，不透传 ipcRenderer，保持 contextIsolation 的安全边界。
 */
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,

  // 应用信息
  app: {
    version: () => ipcRenderer.invoke('app:version'),
    userDataPath: () => ipcRenderer.invoke('app:userDataPath'),
    openPath: (p) => ipcRenderer.invoke('app:openPath', p),
    factoryReset: () => ipcRenderer.invoke('app:factoryReset')
  },

  // 数据备份与迁移
  backup: {
    export: (payload, options) => ipcRenderer.invoke('backup:export', payload, options),
    import: () => ipcRenderer.invoke('backup:import')
  },

  // 文档资料库
  docs: {
    addFile: (payload) => ipcRenderer.invoke('docs:addFile', payload),
    open: (payload) => ipcRenderer.invoke('docs:open', payload),
    deleteFile: (payload) => ipcRenderer.invoke('docs:delete', payload),
    readAll: () => ipcRenderer.invoke('docs:readAll')
  },

  // 本地模型引擎
  llm: {
    status: () => ipcRenderer.invoke('llm:status'),
    load: () => ipcRenderer.invoke('llm:load'),
    generate: (prompt) => ipcRenderer.invoke('llm:generate', { prompt }),
    cancel: () => ipcRenderer.invoke('llm:cancel')
  }
})