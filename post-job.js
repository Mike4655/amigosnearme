// "Post a Job" button (home and jobs pages). Only employer accounts may post;
// employer-job-post.html checks the same employer_profiles row.
async function handlePostJob() {
  var target = 'employer-job-post.html';
  var sb = getSupabase();
  var { data: { session } } = await sb.auth.getSession();
  if (!session) {
    // sign in or create an employer account, then come back to the form
    window.location.href = 'login.html?type=employer&returnTo=' + encodeURIComponent(target);
    return;
  }
  var { data: employer } = await sb.from('employer_profiles').select('id').eq('owner_id', session.user.id).maybeSingle();
  if (employer) { window.location.href = target; return; }
  alert(document.body.classList.contains('en')
    ? 'Job postings are for employers only.\nPlease create a separate employer account with a different email address.'
    : 'Las publicaciones de trabajo son solo para empleadores.\nPor favor crea una cuenta de empleador con un correo diferente.');
}
