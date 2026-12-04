
const signupForm = document.getElementById('signupForm');
const message = document.getElementById('message');

signupForm.addEventListener('submit', function (e) {
    e.preventDefault();

    const name = e.target.name.value;
    const email = e.target.email.value;
    const phone = e.target.phone.value;
    const password = e.target.password.value;

    console.log({
        name,
        email,
        phone,
        password
    });

    message.style.color = '#55d69e';
    message.innerText = 'Form submitted successfully!';
});

