const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('portage', {
  call: async (action, payload) => {
    const answer = await ipcRenderer.invoke('portage', action, payload)
    if (answer.error) throw Error(answer.error)
    return answer.value
  },
})
