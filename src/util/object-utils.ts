export function lookup(obj: any, key: string): any {
  //isDebug && console.log("Asked to lookup ", key, " in ", obj);
  return key.split(".").reduce((o, k) => o && o[k], obj)
}

export function setFromStringPath(obj: any, key: string, value: any): any {
  return setFromArrayPath(obj, key.split("."), value)
}

export function setFromArrayPath(obj: any, keys: string[], value: any): any {
  if (obj === undefined) {
    throw new Error("setFromStringPath called on an undefined object as the target for " + keys.join(".") + " : " + value)
  }
  const [h, hx] = keys
  if (hx === undefined) {
    obj[h] = value
    return obj
  }
  else {
    const v = obj[h] || (isNaN(parseInt(hx)) ? {} : [])
    obj[h] = setFromArrayPath(v, keys.slice(1), value)
    return obj
  }
}

export function setListFromStringPath(obj: any, key: string, value: any): any {
  return setListFromArrayPath(obj, key.split("."), value)
}

export function setListFromArrayPath(obj: any, keys: string[], value: any): any {
  const [h, hx] = keys
  if (hx === undefined) {
    if (obj[h]) {
      obj[h] = [...obj[h], value]
    }
    else {
      obj[h] = [value]
    }
    return obj
  }
  else {
    const v = obj[h] || {}
    obj[h] = setFromArrayPath(v, keys.slice(1), value)
    return obj
  }
}

export const optEntry = <T>(key: string, value: T): Record<string, T> | Record<string, never> => {
  if (value === undefined) return {}
  else return { [key]: value }
}

export const optNullableEntry = <T>(key: string, value: T): Record<string, T> | Record<string, never> => {
  if (value === undefined || value === null) return {}
  else return { [key]: value }
}

export function valueOnlyCopy(obj: any): any {
  return Object.fromEntries(
    Object.entries(obj).filter(x => typeof x[1] !== "function")
  )
}
