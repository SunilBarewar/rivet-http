class RadixNode {
  label: string;
  children: Map<string, RadixNode> = new Map();
  isEnd: boolean = false;

  constructor(label: string) {
    this.label = label;
  }
}

export class RadixTree {
  root: RadixNode;

  constructor() {
    this.root = new RadixNode('');
  }

  search(word: string) {
    let node = this.root;
    let i = 0;

    while (i < word.length) {
      // 1. get the child node which starts with current word[i]
      const child = node.children.get(word[i] ?? '');
      if (!child) return false;

      // 2. check the label is prefix of word from current position i
      const prefix = child.label;

      // if current index i + length of prefix(label) greater than word means we can't get the exact word by adding prefix
      if (i + prefix.length > word.length) return false;

      for (let j = 1; j < prefix.length; j++) {
        if (word[i + j] !== prefix[j]) return false;
      }

      i += prefix.length;

      node = child;
    }

    return node.isEnd;
  }

  insert(word: string) {
    let node = this.root;
    let i = 0;

    const wordLen = word.length;

    while (i <= wordLen) {
      // Case A: path already exists.
      if (i == wordLen) {
        node.isEnd = true;
        return;
      }

      let child = node.children.get(word[i] ?? '');
      // CASE B: No child exists
      if (!child) {
        const leaf = new RadixNode(word.slice(i));
        leaf.isEnd = true;
        node.children.set(word[i] ?? '', leaf);
        return;
      }

      // get common prefix length
      let k = 1;
      let label = child.label;
      while (k < label.length && i + k < wordLen && word[i + k] === label[k]) {
        k++;
      }

      if (k === label.length) {
        i = i + k;
        node = child;
        continue;
      }

      // CASE D: split the edge at k

      const mid = new RadixNode(label.slice(0, k));
      child.label = label.slice(k);

      mid.children.set(child.label[0] ?? '', child);

      node.children.set(word[i] ?? '', mid);

      i = i + k;

      if (i == wordLen) {
        mid.isEnd = true;
      } else {
        const leaf = new RadixNode(word.slice(i));
        leaf.isEnd = true;
        mid.children.set(leaf.label[0] ?? '', leaf);
      }

      return;
    }
  }
}
