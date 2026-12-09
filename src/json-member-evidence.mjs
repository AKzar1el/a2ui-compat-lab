const MAX_COMPARISON_DEPTH = 256;

// Call only after JSON.parse has validated syntax. Compare escaped-equivalent
// names within their own object; braces and colons inside strings are inert.
// Reject numeric overflow, underflow to zero, and negative zero before
// normalization can silently replace them with null or ordinary zero.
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
    } else if (char === '-' || (char >= '0' && char <= '9')) {
      const start = i;
      while (i + 1 < contents.length && '0123456789.eE+-'.includes(contents[i + 1])) i++;
      const token = contents.slice(start, i + 1);
      const number = Number(token);
      if (!Number.isFinite(number))
        throw new SyntaxError(label + ' contains a non-finite JSON number; input contents omitted');
      if (number === 0 && /[1-9]/.test(token.split(/[eE]/, 1)[0]))
        throw new SyntaxError(label + ' contains JSON number underflow to zero; input contents omitted');
      if (Object.is(number, -0))
        throw new SyntaxError(label + ' contains negative zero; input contents omitted');
    }
  }
}
