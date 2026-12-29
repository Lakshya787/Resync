export const QUIZ_EVAL_FIXTURES = [
  {
    id: "react-useeffect-cleanup",
    difficulty: "Medium",
    transcript: `
When a React component subscribes to an external resource such as a WebSocket, event listener, or setInterval inside useEffect, forgetting to return a cleanup function causes memory leaks and stale state updates after unmount. React runs the cleanup function right before re-running the effect on dependency changes and when the component unmounts. When fetching async data in useEffect, using an AbortController or a boolean ignore flag avoids race conditions when fast navigations trigger overlapping responses.
    `.trim(),
    sampleQuiz: [
      {
        id: "r1",
        question: "Why should a React useEffect return a cleanup function for subscriptions?",
        options: [
          "To prevent memory leaks and stale callbacks",
          "To skip the initial component render",
          "To convert props into local state",
          "To disable StrictMode double rendering",
        ],
        answer: "To prevent memory leaks and stale callbacks",
        topic: "Effect Cleanup",
        explanation: "Cleanup unsubscribes listeners and timers before re-renders and unmount.",
      },
      {
        id: "r2",
        question: "When does React execute the cleanup function returned from useEffect?",
        options: [
          "Only when the browser tab closes",
          "Before the effect re-runs and on component unmount",
          "Immediately before the first render",
          "Only when an uncaught exception occurs",
        ],
        answer: "Before the effect re-runs and on component unmount",
        topic: "Effect Lifecycle",
        explanation: "React runs cleanup before subsequent effect runs and on unmount.",
      },
      {
        id: "r3",
        question: "How can async fetches in useEffect avoid race conditions from stale responses?",
        options: [
          "Use AbortController or an ignore flag in cleanup",
          "Store promises inside window.localStorage",
          "Remove the dependency array completely",
          "Mutate component props directly",
        ],
        answer: "Use AbortController or an ignore flag in cleanup",
        topic: "Async Race Conditions",
        explanation: "Canceling or ignoring outdated requests ensures only the latest request updates state.",
      },
      {
        id: "r4",
        question: "Which side effect commonly requires cleanup inside useEffect?",
        options: [
          "Pure arithmetic inside render",
          "Adding a window resize event listener",
          "Returning JSX elements",
          "Declaring a static constant",
        ],
        answer: "Adding a window resize event listener",
        topic: "Event Listeners",
        explanation: "DOM and WebSocket listeners accumulate unless removed in cleanup.",
      },
      {
        id: "r5",
        question: "What triggers useEffect cleanup besides component unmount?",
        options: [
          "A dependency listed in the dependency array changing",
          "Clicking inside an unrelated page",
          "Refreshing CSS stylesheets",
          "Changing the browser zoom level",
        ],
        answer: "A dependency listed in the dependency array changing",
        topic: "Effect Dependencies",
        explanation: "Dependency updates tear down the previous effect before running the next one.",
      },
    ],
  },
  {
    id: "http-cookies-csrf",
    difficulty: "Hard",
    transcript: `
Storing JWT session tokens in HttpOnly cookies prevents client-side JavaScript from reading the credential during an XSS attack, unlike localStorage. Because browsers automatically send cookies with cross-origin requests when SameSite=None is used, servers add CSRF defense such as matching a readable csrfToken cookie against an X-CSRF-Token request header using double-submit validation or proxying API requests under a first-party origin.
    `.trim(),
    sampleQuiz: [
      {
        id: "c1",
        question: "Why are HttpOnly cookies safer than localStorage for storing session tokens?",
        options: [
          "Client-side JavaScript cannot read HttpOnly cookies during XSS",
          "HttpOnly cookies never expire automatically",
          "Browsers encrypt localStorage only on mobile",
          "HttpOnly cookies compress JWT signatures",
        ],
        answer: "Client-side JavaScript cannot read HttpOnly cookies during XSS",
        topic: "HttpOnly Cookies",
        explanation: "HttpOnly blocks document.cookie access from injected scripts.",
      },
      {
        id: "c2",
        question: "Why can cookie authentication require extra CSRF protection?",
        options: [
          "Browsers attach cookies automatically to requests",
          "Cookies cannot carry HTTPS traffic",
          "Servers ignore POST bodies when cookies exist",
          "JWT tokens forbid custom HTTP headers",
        ],
        answer: "Browsers attach cookies automatically to requests",
        topic: "CSRF Threat",
        explanation: "Automatic cookie transmission lets cross-site forms/requests trigger actions unless guarded.",
      },
      {
        id: "c3",
        question: "How does double-submit CSRF validation verify a mutating request?",
        options: [
          "Matching a readable csrfToken cookie against an X-CSRF-Token header",
          "Hashing the user password twice in localStorage",
          "Disabling TLS on preflight OPTIONS calls",
          "Sending credentials inside the URL query string",
        ],
        answer: "Matching a readable csrfToken cookie against an X-CSRF-Token header",
        topic: "Double-Submit CSRF",
        explanation: "Third-party origins cannot read cookies to copy the value into a custom header.",
      },
      {
        id: "c4",
        question: "How does proxying /api through the frontend origin help cookie security?",
        options: [
          "Requests remain first-party rather than cross-site",
          "It removes the need for JSON parsing",
          "It bypasses JWT signature verification",
          "It disables browser SameSite rules",
        ],
        answer: "Requests remain first-party rather than cross-site",
        topic: "First-Party Proxy",
        explanation: "First-party rewrites allow stricter SameSite cookie behavior.",
      },
      {
        id: "c5",
        question: "Which cookie attribute allows cross-site cookie delivery over HTTPS?",
        options: [
          "SameSite=None",
          "SameSite=Strict",
          "Domain=localhostOnly",
          "MaxAge=0",
        ],
        answer: "SameSite=None",
        topic: "SameSite Attribute",
        explanation: "Cross-site requests require SameSite=None paired with Secure.",
      },
    ],
  },
  {
    id: "binary-search-bounds",
    difficulty: "Easy",
    transcript: `
Binary search locates a target value in a sorted array by comparing the middle element and discarding half of the remaining search interval on each step, achieving O(log n) worst-case time complexity and O(1) space iteratively. Computing mid as low + Math.floor((high - low) / 2) avoids integer overflow compared to (low + high) / 2 in fixed-width languages.
    `.trim(),
    sampleQuiz: [
      {
        id: "b1",
        question: "What precondition must hold before running binary search on an array?",
        options: [
          "The array must be sorted",
          "The array length must be a power of two",
          "Every element must be negative",
          "The array cannot contain even numbers",
        ],
        answer: "The array must be sorted",
        topic: "Sorted Precondition",
        explanation: "Binary search relies on ordering to safely discard half of the elements.",
      },
      {
        id: "b2",
        question: "What is the worst-case time complexity of binary search?",
        options: ["O(log n)", "O(n)", "O(n log n)", "O(n^2)"],
        answer: "O(log n)",
        topic: "Time Complexity",
        explanation: "Halving the interval each iteration finishes in logarithmic steps.",
      },
      {
        id: "b3",
        question: "How much auxiliary space does iterative binary search require?",
        options: ["O(1)", "O(n)", "O(log n)", "O(n^2)"],
        answer: "O(1)",
        topic: "Space Complexity",
        explanation: "Iterative binary search tracks only a few index variables.",
      },
      {
        id: "b4",
        question: "Why compute mid as low + Math.floor((high - low) / 2)?",
        options: [
          "To prevent integer overflow from summing low and high",
          "To sort unsorted arrays automatically",
          "To return floating-point indices",
          "To double the search window",
        ],
        answer: "To prevent integer overflow from summing low and high",
        topic: "Overflow Safety",
        explanation: "Adding large low + high values can overflow fixed-bit integers.",
      },
      {
        id: "b5",
        question: "How much of the remaining range does binary search eliminate per step?",
        options: [
          "One half of the remaining elements",
          "Only one single element",
          "Always three quarters",
          "All duplicate values at once",
        ],
        answer: "One half of the remaining elements",
        topic: "Interval Halving",
        explanation: "Comparing against mid rules out either the left or right half.",
      },
    ],
  },
];
