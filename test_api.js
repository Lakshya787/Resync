const fetch = require('node-fetch');

async function test() {
  try {
    const res = await fetch("https://resync-zq7l.onrender.com/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        goal: "Master ReactJS",
        user_id: "test_user",
        max_videos: 5
      })
    });
    const data = await res.json();
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(err);
  }
}

test();
