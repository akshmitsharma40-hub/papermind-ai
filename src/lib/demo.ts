export interface DemoPaperFile {
  fileName: string;
  fileType: string;
  rawText: string;
}

interface DemoQuestion {
  text: string;
  unit: number;
  alt?: string;
}

const UNIT_TITLES: Record<number, string> = {
  1: 'Foundations',
  2: 'Stacks, Queues & Recursion',
  3: 'Trees',
  4: 'Graphs',
  5: 'Searching, Sorting & Hashing',
};

function q(text: string, unit: number, alt?: string): DemoQuestion {
  return { text, unit, alt };
}

// Section A — 2-mark questions
const A_TIME = q('Define time complexity and space complexity of an algorithm.', 1);
const A_CIRCULAR = q('What is a circular linked list? State one advantage.', 1);
const A_ARRAY_LINKED = q('Differentiate between an array and a singly linked list.', 1);
const A_STACK = q('What is a stack? State its LIFO property.', 2);
const A_DEQUE = q('Define a deque and give one of its applications.', 2);
const A_INFIX_1 = q('Convert the infix expression A + B * C to postfix.', 2);
const A_INFIX_2 = q('Convert the infix expression (A + B) * C to postfix.', 2);
const A_FULL_TREE = q('What is a full binary tree?', 3);
const A_AVL = q('Define an AVL tree and state its balance factor.', 3);
const A_EXPR_TREE = q('What is an expression tree? Draw the expression tree for (A + B) * C.', 3);
const A_COMPLETE_TREE = q('What is a complete binary tree?', 3);
const A_SPANNING = q('What is a spanning tree?', 4);
const A_BFS_DFS = q('Differentiate between BFS and DFS.', 4);
const A_DEGREE = q('Define the degree of a vertex in a graph with an example.', 4);
const A_TOPO = q('What is topological sorting? State one application.', 4);
const A_PATH_CYCLE = q('Define path and cycle in a graph with an example.', 4);
const A_HASH = q('Define hashing and load factor.', 5);
const A_STABLE = q('What is a stable sorting algorithm? Name two.', 5);
const A_QUICK_WORST = q('State the worst-case time complexity of quick sort and explain why it occurs.', 5);
const A_PRIORITY = q('What is a priority queue? Give one application.', 2);
const A_QUEUE_OPS = q('List the operations performed on a queue.', 2);
const A_COLLISION = q('Define collision in hashing and name one resolution method.', 5);
const A_QUEUE_FIFO = q('What is a queue? State its FIFO property.', 2);

// Section B — 7-mark questions
const B_LL_INSERT = q(
  'Write an algorithm to insert a node at the end of a singly linked list and analyze its time complexity.',
  1,
);
const B_POLY = q('Explain the representation of a polynomial using a linked list with a suitable example.', 1);
const B_POSTFIX_1 = q(
  'Convert the infix expression (A + B) * (C - D) / E to postfix using a stack. Show all steps.',
  2,
);
const B_POSTFIX_2 = q(
  'Convert the infix expression (A + B) * C - D / E to postfix using a stack. Show all steps.',
  2,
);
const B_CQ_1 = q('Explain the push and pop operations on a circular queue with a suitable example.', 2);
const B_CQ_2 = q(
  'Explain the push and pop operations on a circular queue. How are overflow and underflow handled?',
  2,
);
const B_FACT = q('Write a recursive function to find the factorial of n. Trace its recursion tree for n = 4.', 2);
const B_AVL_1 = q(
  'Construct an AVL tree by inserting the keys 30, 20, 40, 10, 25, 35, 50 one by one. Show every rotation.',
  3,
);
const B_AVL_2 = q(
  'Construct an AVL tree by inserting the keys 50, 30, 70, 20, 40, 60, 80 one by one. Show every rotation.',
  3,
);
const B_AVL_3 = q(
  'Construct an AVL tree by inserting the keys 45, 25, 65, 15, 35, 55, 75 one by one. Show every rotation.',
  3,
);
const B_BST_1 = q('Explain the insertion and deletion operations in a binary search tree with suitable examples.', 3);
const B_BST_2 = q('Explain insertion and deletion in a binary search tree with suitable examples.', 3);
const B_MST_1 = q(
  "Explain Prim's and Kruskal's algorithms for finding a minimum spanning tree. Compare their time complexities.",
  4,
);
const B_MST_2 = q(
  "Explain Prim's and Kruskal's algorithms for finding a minimum spanning tree with a suitable example.",
  4,
);
const B_DIJKSTRA_1 = q(
  "Explain Dijkstra's shortest path algorithm with a suitable example and derive its time complexity.",
  4,
);
const B_DIJKSTRA_2 = q(
  "Explain Dijkstra's shortest path algorithm with a suitable example. Compare its complexity with Bellman-Ford.",
  4,
);
const B_BINARY = q('Explain binary search with a suitable example and derive its time complexity.', 5);
const B_HEAP = q('Explain heap sort with a suitable example and derive its time complexity.', 5);
const B_QUICK = q('Sort the array 44, 12, 78, 31, 9, 55 using quick sort and show every pass.', 5);

// Section C — 15-mark questions with internal choice
const C_STACK_LL = q(
  'Implement a stack using a linked list. Write C functions for push, pop, and peek, and state the time complexity of each operation.',
  2,
);
const C_INFIX_PROG = q(
  'Write a C program to convert an infix expression to postfix using a stack. Show the stack state after each step.',
  2,
);
const C_QUEUE_TWO_STACKS = q(
  'Implement a queue using two stacks and explain the time complexity of enqueue and dequeue operations.',
  2,
);
const C_CIRCULAR_QUEUE = q(
  'Design a circular queue using an array. Write the insertion and deletion algorithms and explain how overflow and underflow are handled.',
  2,
);
const C_DEQUE = q(
  'Explain the working of a double-ended queue (deque). Write algorithms to insert and delete an element at both ends.',
  2,
);
const C_AVL_ROT = q('Explain AVL tree rotations (LL, RR, LR, and RL) with suitable examples.', 3);
const C_AVL_OPS = q('Explain the insertion and deletion operations in an AVL tree with suitable examples.', 3);
const C_BST_HEAP = q(
  'Construct a binary search tree and a max heap from the keys 40, 20, 60, 10, 30, 50. Compare their search complexities.',
  3,
);
const C_BFS_DFS = q(
  'Explain breadth-first search and depth-first search with suitable examples. Compare their applications and time complexities.',
  4,
);
const C_DIJKSTRA = q(
  "Explain Dijkstra's shortest path algorithm with a suitable example. Show the distance table after every iteration.",
  4,
);
const C_QUICK_1 = q(
  'Explain quick sort with its partition algorithm. Sort the array 35, 12, 48, 27, 9, 41 and show every pass.',
  5,
);
const C_QUICK_2 = q(
  'Explain quick sort with its partition algorithm. Sort the array 22, 15, 38, 10, 31, 27 and show every pass.',
  5,
);
const C_QUICK_3 = q(
  'Explain quick sort with its partition algorithm. Sort the array 46, 19, 52, 33, 8, 41 and show every pass.',
  5,
);
const C_MERGE = q('Explain merge sort with a suitable example. Write its recurrence relation and solve it.', 5);
const C_HASH = q(
  'Explain hashing in detail. Discuss collision resolution using chaining and open addressing with suitable examples.',
  5,
);
const C_BINARY = q(
  'Explain binary search with a suitable example, derive its time complexity, and compare it with linear search.',
  5,
);

interface DemoYear {
  year: number;
  sectionA: DemoQuestion[];
  sectionB: DemoQuestion[];
  sectionC: DemoQuestion[];
}

const YEARS: DemoYear[] = [
  {
    year: 2021,
    sectionA: [A_TIME, A_CIRCULAR, A_STACK, A_DEQUE, A_FULL_TREE, A_EXPR_TREE, A_SPANNING, A_DEGREE, A_HASH, A_QUEUE_OPS],
    sectionB: [B_LL_INSERT, B_POSTFIX_1, B_AVL_1, B_MST_1, B_BINARY],
    sectionC: [
      { ...C_STACK_LL, alt: C_INFIX_PROG.text },
      { ...C_AVL_ROT, alt: C_AVL_OPS.text },
      { ...C_QUICK_1, alt: C_MERGE.text },
    ],
  },
  {
    year: 2022,
    sectionA: [A_TIME, A_ARRAY_LINKED, A_INFIX_1, A_FULL_TREE, A_SPANNING, A_BFS_DFS, A_TOPO, A_PRIORITY, A_STABLE, A_COLLISION],
    sectionB: [B_POLY, B_CQ_1, B_BST_1, B_MST_2, B_HEAP],
    sectionC: [
      { ...C_CIRCULAR_QUEUE, alt: C_DEQUE.text },
      { ...C_BFS_DFS, alt: C_DIJKSTRA.text },
      { ...C_MERGE, alt: C_QUICK_2.text },
    ],
  },
  {
    year: 2023,
    sectionA: [A_TIME, A_CIRCULAR, A_DEQUE, A_AVL, A_BFS_DFS, A_HASH, A_STABLE, A_QUEUE_OPS, A_COMPLETE_TREE, A_PRIORITY],
    sectionB: [B_LL_INSERT, B_POSTFIX_2, B_AVL_2, B_DIJKSTRA_1, B_BINARY],
    sectionC: [
      { ...C_STACK_LL, alt: C_QUEUE_TWO_STACKS.text },
      { ...C_AVL_ROT, alt: C_BST_HEAP.text },
      { ...C_HASH, alt: C_BINARY.text },
    ],
  },
  {
    year: 2024,
    sectionA: [A_TIME, A_ARRAY_LINKED, A_INFIX_2, A_FULL_TREE, A_SPANNING, A_QUICK_WORST, A_HASH, A_COLLISION, A_QUEUE_FIFO, A_PATH_CYCLE],
    sectionB: [B_POLY, B_CQ_2, B_BST_2, B_DIJKSTRA_1, B_HEAP],
    sectionC: [
      { ...C_CIRCULAR_QUEUE, alt: C_DEQUE.text },
      { ...C_BFS_DFS, alt: C_DIJKSTRA.text },
      { ...C_QUICK_3, alt: C_MERGE.text },
    ],
  },
  {
    year: 2025,
    sectionA: [A_TIME, A_CIRCULAR, A_DEQUE, A_AVL, A_SPANNING, A_BFS_DFS, A_HASH, A_STABLE, A_QUICK_WORST, A_COMPLETE_TREE],
    sectionB: [B_LL_INSERT, B_FACT, B_AVL_3, B_DIJKSTRA_2, B_QUICK],
    sectionC: [
      { ...C_STACK_LL, alt: C_QUEUE_TWO_STACKS.text },
      { ...C_AVL_ROT, alt: C_BST_HEAP.text },
      { ...C_HASH, alt: C_BINARY.text },
    ],
  },
];

function unitTag(unit: number): string {
  return `[Unit ${unit}: ${UNIT_TITLES[unit]}]`;
}

function questionLines(section: DemoQuestion[], startNumber: number, marks: number): string[] {
  const lines: string[] = [];
  let n = startNumber;
  for (const item of section) {
    lines.push(`${n}. ${item.text} ${unitTag(item.unit)} [${marks}]`);
    if (item.alt) {
      lines.push('OR');
      lines.push(`${item.alt} ${unitTag(item.unit)} [${marks}]`);
    }
    n += 1;
  }
  return lines;
}

function buildRawPaper(item: DemoYear): string {
  const sectionBStart = item.sectionA.length + 1;
  const sectionCStart = item.sectionA.length + item.sectionB.length + 1;
  return [
    'NORTHFIELD INSTITUTE OF TECHNOLOGY',
    'Department of Computer Science & Engineering',
    'B.Tech (Computer Science & Engineering) - Semester III',
    `End Semester Examination ${item.year}`,
    'Subject: Data Structures & Algorithms (CS-301)',
    'Time: 3 Hours    Maximum Marks: 100',
    'General Instructions: Section A and Section B are compulsory. Section C has an internal choice in each question.',
    '',
    'Section A — Very Short Answer Questions',
    'Answer all questions. Each question carries 2 marks.',
    ...questionLines(item.sectionA, 1, 2),
    '',
    'Section B — Short Answer Questions',
    'Answer all questions. Each question carries 7 marks.',
    ...questionLines(item.sectionB, sectionBStart, 7),
    '',
    'Section C — Long Answer Questions',
    'Answer all questions. Each question carries 15 marks and has an internal choice.',
    ...questionLines(item.sectionC, sectionCStart, 15),
    '',
  ].join('\n');
}

export const DEMO_PAPERS: DemoPaperFile[] = YEARS.map((item) => ({
  fileName: `DSA_${item.year}_PYQ.txt`,
  fileType: 'text/plain',
  rawText: buildRawPaper(item),
}));

export const DEMO_INFO = {
  subject: 'Data Structures & Algorithms',
  code: 'CS-301',
  university: 'Northfield Institute of Technology',
  years: '2021–2025',
  description: 'Five complete papers with direct repeats, modified questions, numerical changes, unit tags, and internal choices.',
};
