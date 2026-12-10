async function api(route, method='GET', body) {
  const token=sessionStorage.getItem('studyflow.token');
  const headers=token?{Authorization:'Bearer '+token}:{};
  if(body) headers['Content-Type']='application/json';
  let response;
  try { response=await fetch('/api/'+route,{method,headers,body:body?JSON.stringify(body):undefined}); }
  catch { throw Error('Нет связи с сервером. Проверьте, запущен ли StudyFlow.'); }
  const data=await response.json();
  if(!response.ok) {
    if(response.status===401 && !location.pathname.endsWith('auth.html')) {
      sessionStorage.removeItem('studyflow.token');
      location.replace('auth.html?expired=1');
    }
    throw Error(data.error);
  }
  return data;
}
