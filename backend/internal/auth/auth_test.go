package auth

import "testing"

func TestRejectedBeforeStorage(t *testing.T) {
	s := New(nil)
	for _, c := range []Credentials{{"ab", "valid"}, {"abc", "123"}, {"ааб", "12345"}} {
		if _, _, e := s.Authenticate(c, true); e != ErrInvalid {
			t.Fatal(c.Login)
		}
	}
	for _, n := range []string{"uSER", "bad-name", "аб"} {
		if _, e := s.Name(User{Login: "user"}, n); e != ErrInvalid {
			t.Fatal(n)
		}
	}
}
