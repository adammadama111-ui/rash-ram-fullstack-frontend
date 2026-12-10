const form=document.querySelector('#auth'), output=document.querySelector('#error');
let register=false;
if(location.search) output.textContent='Для продолжения войдите в аккаунт.';
document.querySelector('#mode').onclick=event=>{
  register=!register;
  document.querySelector('#name-label').hidden=!register;
  form.elements.name.required=register;
  form.elements.password.autocomplete=register?'new-password':'current-password';
  document.querySelector('#heading').textContent=register?'Регистрация':'Вход';
  document.querySelector('#submit').textContent=register?'Зарегистрироваться':'Войти';
  event.target.textContent=register?'Уже есть аккаунт':'Создать аккаунт';
  output.textContent='';
};
form.onsubmit=async event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  try {
    if(register) await api('auth/register','POST',data);
    const {token}=await api('auth/login','POST',data);
    sessionStorage.setItem('studyflow.token',token); location.replace('index.html');
  } catch(e) { output.textContent=e.message; }
};
