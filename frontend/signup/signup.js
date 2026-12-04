const signupForm = document.getElementById("signupForm");
const message = document.getElementById("message");

signupForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  const name = e.target.name.value;
  const email = e.target.email.value;
  const phone = e.target.phone.value;
  const password = e.target.password.value;

  try {
    const response = await axios.post("http://localhost:3000/user/signup", {
      name,
      email,
      phone,
      password,
    });

    message.style.color = "#55d69e";
    message.innerText = response.data.message;

    signupForm.reset();
  } catch (err) {
    message.style.color = "#ff6b6b";

    message.innerText = err.response
      ? err.response.data.message
      : "Unable to connect to server";
  }
});
