export function getStorageData<T>(
  key: string,
  defaultValue: T,
  legacyKeys: string[] = [],
): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T

    for (const legacyKey of legacyKeys) {
      const legacyRaw = localStorage.getItem(legacyKey)
      if (!legacyRaw) continue
      const parsed = JSON.parse(legacyRaw) as T
      setStorageData(key, parsed)
      return parsed
    }

    return defaultValue
  } catch {
    return defaultValue
  }
}

export function setStorageData<T>(key: string, data: T) {
  localStorage.setItem(key, JSON.stringify(data))
}

