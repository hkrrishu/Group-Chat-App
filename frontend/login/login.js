
const loginForm = document.getElementById('loginForm');
const message = document.getElementById('message');

loginForm.addEventListener('submit', function (e) {
    e.preventDefault();

    const identifier = e.target.identifier.value;
    const password = e.target.password.value;

    console.log({
        identifier,
        password
    });

    message.style.color = '#55d69e';
    message.innerText = 'Login form submitted successfully!';
});
