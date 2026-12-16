/** Hands the file to the browser's downloads under the given name. */
export function saveFile(filename: string, contents: Blob) {
  const url = URL.createObjectURL(contents)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // Later, so the browser has taken the file before its address goes away.
  setTimeout(() => URL.revokeObjectURL(url))
}
