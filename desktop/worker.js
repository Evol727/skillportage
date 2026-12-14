import { parentPort, workerData } from 'node:worker_threads'
import { service } from './service.js'

const api = service(workerData ? { home: workerData, env: {}, restrictToHome: true } : {})
parentPort.on('message', ({ seq, action, payload }) => {
  try {
    const result = api[action](payload)
    parentPort.postMessage({ seq, result })
  } catch (error) {
    parentPort.postMessage({ seq, error: error.message })
  }
})
