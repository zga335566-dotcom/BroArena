// Run only against an isolated temporary database.
package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"github.com/coder/websocket"
	"github.com/fxamacker/cbor/v2"
	"math"
	"net/http"
	"time"
)

const addr = "127.0.0.1:8093"
const origin = "http://" + addr

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	for _, name := range []string{"Stageone", "Stagetwo"} {
		var token string
		post := func(path, body string) map[string]any {
			r, _ := http.NewRequestWithContext(ctx, "POST", origin+"/api/"+path, bytes.NewBufferString(body))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Origin", origin)
			r.Header.Set("X-Broarena-Session", token)
			res, e := http.DefaultClient.Do(r)
			if e != nil {
				panic(e)
			}
			defer res.Body.Close()
			var data map[string]any
			if res.StatusCode >= 300 || json.NewDecoder(res.Body).Decode(&data) != nil {
				panic(path + res.Status)
			}
			return data
		}
		credentials := fmt.Sprintf(`{"login":"%s%d","password":"temporary-%d"}`, name, time.Now().UnixMilli(), time.Now().UnixNano())
		post("auth/register", credentials)
		token = post("auth/login", credentials)["token"].(string)
		post("auth/nick", fmt.Sprintf(`{"nick":"%s"}`, name))
		ticket := post("world/ticket", "{}")["ticket"].(string)
		c, _, e := websocket.Dial(ctx, "ws://"+addr+"/api/world/ws", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}, Subprotocols: []string{"broarena.v3"}})
		if e != nil {
			panic(e)
		}
		defer c.CloseNow()
		if e = c.Write(ctx, websocket.MessageText, []byte(ticket)); e != nil {
			panic(e)
		}
		move := make([]byte, 13)
		move[0], move[1] = 1, 1
		binary.LittleEndian.PutUint32(move[5:], math.Float32bits(1))
		if e = c.Write(ctx, websocket.MessageBinary, move); e != nil {
			panic(e)
		}
		var previous any = int64(-1)
		var x float64
		for {
			kind, b, err := c.Read(ctx)
			var f []any
			if err != nil || kind != websocket.MessageBinary || cbor.Unmarshal(b, &f) != nil || len(f) != 16 || f[4] != "solo" || f[0] != previous {
				panic("binary delta")
			}
			rows, _ := f[10].([]any)
			if len(rows) > 1 || previous == int64(-1) && len(rows) != 1 {
				panic("isolation")
			}
			if len(rows) > 0 {
				row := rows[0].([]any)
				if row[0] != f[3] || len(row) > 4 && row[4] != name {
					panic("identity")
				}
				x = row[1].(float64)
			}
			previous = f[1]
			if x > 124 && f[0] != int64(-1) {
				break
			}
		}
		fmt.Println("OK", name, "login, websocket, movement, isolation")
	}
}
