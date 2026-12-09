const MAX_COMPARISON_DEPTH = 256;

// Call only after JSON.parse has validated syntax. Compare escaped-equivalent
// names within their own object; braces and colons inside strings are inert.
export function assertUniqueJsonMembers(contents, label = 'Comparison JSON') {
  const containers = [];
  for (let i = 0; i < contents.length; i++) {
    const char = contents[i];
    if (char === '{' || char === '[') {
      if (containers.length >= MAX_COMPARISON_DEPTH)
        throw new SyntaxError(label + ' exceeds 256 nesting levels; input contents omitted');
      containers.push(char === '{' ? new Set() : null);
    } else if (char === '}' || char === ']') {
      containers.pop();
    } else if (char === '"') {
      const start = i++;
      while (contents[i] !== '"') {
        if (contents[i] === '\\') i++;
        i++;
      }
      let next = i + 1;
      while (next < contents.length && ' \t\r\n'.includes(contents[next])) next++;
      if (contents[next] !== ':') continue;
      const keys = containers[containers.length - 1];
      const key = JSON.parse(contents.slice(start, i + 1));
      if (keys.has(key))
        throw new SyntaxError(label + ' contains duplicate object members; input contents omitted');
      keys.add(key);
    }
  }
}
